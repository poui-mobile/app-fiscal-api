const errorResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ErroResposta" },
    },
  },
});

const jsonBody = (schemaRef: string, required = true) => ({
  required,
  content: {
    "application/json": {
      schema: { $ref: schemaRef },
    },
  },
});

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "App Fiscal API",
    version: "1.0.0",
    description:
      "API de gestão de notas fiscais de serviço integrada ao Padrão Nacional da NFS-e (Sefin Nacional e ADN Contribuintes). Suporta os ambientes de homologação (produção restrita) e produção.",
  },
  security: [{}],
  servers: [
    { url: "https://app-fiscal-api.vercel.app", description: "Produção (Vercel)" },
    { url: "http://127.0.0.1:4732", description: "Desenvolvimento local" },
  ],
  tags: [
    { name: "Sistema", description: "Saúde da API e configuração" },
    { name: "Notas", description: "Ciclo de vida das notas fiscais" },
    { name: "Clientes", description: "Cadastro de clientes com endereço" },
    { name: "NFS-e Nacional", description: "Consultas às APIs do Padrão Nacional" },
  ],
  paths: {
    "/api/health": {
      get: {
        tags: ["Sistema"],
        summary: "Status da API",
        operationId: "getHealth",
        responses: {
          "200": {
            description: "API operacional",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Health" },
              },
            },
          },
        },
      },
    },
    "/api/config": {
      get: {
        tags: ["Sistema"],
        summary: "Configuração ativa e ambientes disponíveis",
        operationId: "getConfig",
        responses: {
          "200": {
            description: "Configuração atual",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Config" },
              },
            },
          },
        },
      },
    },
    "/api/config/ambiente": {
      put: {
        tags: ["Sistema"],
        summary: "Alterna o ambiente da API NFS-e",
        description:
          "Para `producao` é obrigatório enviar `confirmarProducao: true`, ou a variável de ambiente `NFSE_CONFIRMAR_PRODUCAO=true` estar definida no servidor.",
        operationId: "setAmbiente",
        requestBody: jsonBody("#/components/schemas/AlterarAmbienteRequest"),
        responses: {
          "200": {
            description: "Ambiente alterado",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AlterarAmbienteResponse" },
              },
            },
          },
          "400": errorResponse("Ambiente inválido ou produção não confirmada"),
        },
      },
    },
    "/api/notas": {
      get: {
        tags: ["Notas"],
        summary: "Lista as notas fiscais",
        description: "Retorna somente as notas do ambiente NFS-e selecionado no momento.",
        operationId: "listNotas",
        parameters: [
          {
            name: "status",
            in: "query",
            required: false,
            description: "Filtra por status. Use `todas` ou omita para não filtrar.",
            schema: {
              type: "string",
              enum: ["rascunho", "emitida", "cancelada", "todas"],
            },
          },
          {
            name: "search",
            in: "query",
            required: false,
            description:
              "Busca por nome do tomador, CPF/CNPJ (apenas dígitos), número da nota ou chave de acesso.",
            schema: { type: "string" },
          },
          {
            name: "dataInicial",
            in: "query",
            required: false,
            description: "Data inicial de emissão, inclusive, no formato AAAA-MM-DD.",
            schema: { type: "string", format: "date" },
          },
          {
            name: "dataFinal",
            in: "query",
            required: false,
            description: "Data final de emissão, inclusive, no formato AAAA-MM-DD.",
            schema: { type: "string", format: "date" },
          },
          {
            name: "ordenacao",
            in: "query",
            required: false,
            description:
              "Ordenação da lista. `emissao_numero` ordena por data de emissão e número, ambos decrescentes. `numero` ordena só pelo número, decrescente. O padrão é `numero`.",
            schema: { type: "string", enum: ["emissao_numero", "numero"], default: "numero" },
          },
          {
            name: "page",
            in: "query",
            required: false,
            description: "Página, a partir de 1. Sem `page` e `pageSize`, retorna todos os registros.",
            schema: { type: "integer", minimum: 1 },
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            description: "Quantidade de registros por página. Padrão 10, máximo 100.",
            schema: { type: "integer", minimum: 1, maximum: 100 },
          },
        ],
        responses: {
          "400": errorResponse("Datas inválidas ou intervalo invertido"),
          "200": {
            description: "Lista de notas, da mais recente para a mais antiga",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ListaNotas" },
              },
            },
          },
        },
      },
      post: {
        tags: ["Notas"],
        summary: "Cria uma nota fiscal em rascunho",
        operationId: "createNota",
        requestBody: jsonBody("#/components/schemas/NovaNotaRequest"),
        responses: {
          "201": {
            description: "Rascunho criado",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/NotaResposta" },
              },
            },
          },
          "400": errorResponse("Payload inválido (ver mensagem de validação)"),
        },
      },
    },
    "/api/notas/{id}/emitir": {
      post: {
        tags: ["Notas"],
        summary: "Emite uma nota em rascunho",
        description:
          "Gera a DPS em XML, compacta em gzip, codifica em base64 e envia via `POST /nfse` da Sefin Nacional, usando mTLS quando o certificado e-CNPJ está configurado. Sem certificado, a emissão ocorre em modo simulado (`modoSimulado: true`).",
        operationId: "emitirNota",
        parameters: [{ $ref: "#/components/parameters/NotaId" }],
        responses: {
          "200": {
            description: "Nota emitida",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/EmissaoResposta" },
              },
            },
          },
          "400": errorResponse("Nota não está em rascunho"),
          "404": errorResponse("Nota não encontrada"),
          "502": {
            description: "Falha na comunicação com a API NFS-e Nacional. O XML enviado é gravado na nota.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["ok", "error"],
                  properties: {
                    ok: { type: "boolean", example: false },
                    error: { type: "string" },
                    xmlTransmissao: { type: ["string", "null"] },
                    erroTransmissao: { type: ["string", "null"] },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/api/notas/{id}/cancelar": {
      post: {
        tags: ["Notas"],
        summary: "Cancela uma nota emitida",
        description:
          "Monta o XML `pedRegEvento` em UTF-8, assina `infPedReg` e envia o evento de cancelamento para `POST /nfse/{chaveAcesso}/eventos` da Sefin Nacional.",
        operationId: "cancelarNota",
        parameters: [{ $ref: "#/components/parameters/NotaId" }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CancelarNotaRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Nota cancelada",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CancelamentoResposta" },
              },
            },
          },
          "400": errorResponse("Nota não está emitida"),
          "404": errorResponse("Nota não encontrada"),
          "502": errorResponse("Falha na comunicação com a API NFS-e Nacional"),
        },
      },
    },
    "/api/notas/carregar-api": {
      post: {
        tags: ["Notas"],
        summary: "Carrega as notas emitidas do ADN",
        description:
          "Lê no ADN, com o certificado ativo e o ambiente configurado, as NFS-e em que o titular do certificado é o prestador e insere na tabela de notas fiscais as chaves que ainda não existem.",
        operationId: "carregarNotasEmitidas",
        responses: {
          "200": {
            description: "Notas emitidas carregadas",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CargaNotasEmitidas" },
              },
            },
          },
          "400": errorResponse("Certificado digital ativo não configurado"),
          "502": errorResponse("Falha na consulta ao ADN"),
        },
      },
    },
    "/api/notas/recebidas": {
      get: {
        tags: ["Notas"],
        summary: "Consulta NFS-e recebidas",
        description:
          "Consulta a distribuição de DF-e do ADN com o certificado digital ativo e retorna as notas em que o titular do certificado é o tomador.",
        operationId: "listarNotasRecebidas",
        responses: {
          "200": {
            description: "Notas recebidas localizadas",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ListaNotasRecebidas" },
              },
            },
          },
          "400": errorResponse("Certificado digital ativo não configurado"),
          "502": errorResponse("Falha na consulta ao ADN"),
        },
      },
    },
    "/api/notas/{id}/danfse": {
      get: {
        tags: ["Notas"],
        summary: "Gera o PDF da DANFSE",
        description:
          "Gera a DANFSE a partir do XML de retorno da NFS-e. O parâmetro `situacao` aceita 0 (válida), 1 (substituída) e 2 (cancelada). Sem o parâmetro, nota cancelada usa 2.",
        operationId: "imprimirDanfse",
        parameters: [
          { $ref: "#/components/parameters/NotaId" },
          {
            name: "situacao",
            in: "query",
            required: false,
            schema: { type: "integer", enum: [0, 1, 2] },
            description: "Situação impressa na DANFSE: 0 válida, 1 substituída, 2 cancelada",
          },
        ],
        responses: {
          "200": {
            description: "PDF da DANFSE",
            content: {
              "application/pdf": {
                schema: { type: "string", format: "binary" },
              },
            },
          },
          "400": errorResponse("Nota sem XML de retorno ou situação inválida"),
          "404": errorResponse("Nota não encontrada"),
          "502": errorResponse("Falha ao obter o XML de retorno ou gerar a DANFSE"),
        },
      },
    },
    "/api/notas/{id}": {
      delete: {
        tags: ["Notas"],
        summary: "Exclui um rascunho",
        description: "Somente notas com status `rascunho` podem ser excluídas.",
        operationId: "excluirNota",
        parameters: [{ $ref: "#/components/parameters/NotaId" }],
        responses: {
          "200": {
            description: "Rascunho excluído",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Sucesso" },
              },
            },
          },
          "400": errorResponse("Nota não é um rascunho"),
          "404": errorResponse("Nota não encontrada"),
        },
      },
    },
    "/api/clientes": {
      get: {
        tags: ["Clientes"],
        summary: "Lista os clientes cadastrados",
        operationId: "listClientes",
        parameters: [
          {
            name: "search",
            in: "query",
            required: false,
            description: "Busca por nome ou CNPJ",
            schema: { type: "string" },
          },
          {
            name: "page",
            in: "query",
            required: false,
            description: "Página, a partir de 1. Sem `page` e `pageSize`, retorna todos os registros.",
            schema: { type: "integer", minimum: 1 },
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            description: "Quantidade de registros por página. Padrão 10, máximo 100.",
            schema: { type: "integer", minimum: 1, maximum: 100 },
          },
        ],
        responses: {
          "200": {
            description: "Lista de clientes",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ListaClientes" },
              },
            },
          },
        },
      },
      post: {
        tags: ["Clientes"],
        summary: "Cadastra um novo cliente",
        operationId: "createCliente",
        requestBody: jsonBody("#/components/schemas/NovoClienteRequest"),
        responses: {
          "201": {
            description: "Cliente cadastrado",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ClienteResposta" },
              },
            },
          },
          "400": errorResponse("CNPJ ou nome inválido"),
          "409": errorResponse("CNPJ já cadastrado"),
        },
      },
    },
    "/api/clientes/{cnpj}": {
      get: {
        tags: ["Clientes"],
        summary: "Consulta um cliente pelo CNPJ",
        operationId: "getCliente",
        parameters: [{ $ref: "#/components/parameters/ClienteCnpj" }],
        responses: {
          "200": {
            description: "Cliente encontrado",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ClienteResposta" },
              },
            },
          },
          "400": errorResponse("CNPJ inválido"),
          "404": errorResponse("Cliente não encontrado"),
        },
      },
      put: {
        tags: ["Clientes"],
        summary: "Atualiza o nome do cliente",
        operationId: "updateCliente",
        parameters: [{ $ref: "#/components/parameters/ClienteCnpj" }],
        requestBody: jsonBody("#/components/schemas/AtualizarClienteRequest"),
        responses: {
          "200": {
            description: "Cliente atualizado",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ClienteResposta" },
              },
            },
          },
          "400": errorResponse("CNPJ ou nome inválido"),
          "404": errorResponse("Cliente não encontrado"),
        },
      },
      delete: {
        tags: ["Clientes"],
        summary: "Remove um cliente pelo CNPJ",
        operationId: "deleteCliente",
        parameters: [{ $ref: "#/components/parameters/ClienteCnpj" }],
        responses: {
          "200": {
            description: "Cliente removido",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Sucesso" },
              },
            },
          },
          "400": errorResponse("CNPJ inválido"),
          "404": errorResponse("Cliente não encontrado"),
        },
      },
    },
    "/api/nfse/codigos-tributacao": {
      get: {
        tags: ["NFS-e Nacional"],
        summary: "Lista os códigos de tributação nacional",
        description:
          "Retorna os 338 códigos oficiais `cTribNac` do Anexo B da NFS-e Nacional. Use `search` para filtrar por código ou descrição.",
        operationId: "listCodigosTributacao",
        parameters: [
          {
            name: "search",
            in: "query",
            required: false,
            schema: { type: "string" },
            description: "Filtro por código, item da LC 116 ou descrição",
          },
        ],
        responses: {
          "200": {
            description: "Lista de códigos",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items", "total"],
                  properties: {
                    total: { type: "integer" },
                    items: {
                      type: "array",
                      items: { $ref: "#/components/schemas/CodigoTributacaoNacional" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/api/nfse/codigos-tributacao/{codigo}": {
      get: {
        tags: ["NFS-e Nacional"],
        summary: "Consulta um código de tributação nacional",
        operationId: "getCodigoTributacao",
        parameters: [
          {
            name: "codigo",
            in: "path",
            required: true,
            schema: { type: "string", example: "010101" },
          },
        ],
        responses: {
          "200": {
            description: "Código encontrado",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean" },
                    item: { $ref: "#/components/schemas/CodigoTributacaoNacional" },
                  },
                },
              },
            },
          },
          "404": errorResponse("Código de tributação nacional não encontrado"),
        },
      },
    },
    "/api/nfse/municipios": {
      get: {
        tags: ["NFS-e Nacional"],
        summary: "Lista os municípios IBGE",
        description:
          "Retorna os 5570 municípios do Anexo A da NFS-e Nacional. Use `search` para filtrar por código, nome ou UF.",
        operationId: "listMunicipios",
        parameters: [
          {
            name: "search",
            in: "query",
            required: false,
            schema: { type: "string" },
          },
          {
            name: "page",
            in: "query",
            required: false,
            schema: { type: "integer", default: 1 },
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            schema: { type: "integer", default: 20 },
          },
        ],
        responses: {
          "200": {
            description: "Lista paginada de municípios",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items", "total", "hasNext"],
                  properties: {
                    total: { type: "integer" },
                    hasNext: { type: "boolean" },
                    items: {
                      type: "array",
                      items: { $ref: "#/components/schemas/MunicipioIbge" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/api/nfse/municipios/{codigo}": {
      get: {
        tags: ["NFS-e Nacional"],
        summary: "Consulta um município IBGE",
        operationId: "getMunicipio",
        parameters: [
          {
            name: "codigo",
            in: "path",
            required: true,
            schema: { type: "string", example: "3547809" },
          },
        ],
        responses: {
          "200": {
            description: "Município encontrado",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean" },
                    item: { $ref: "#/components/schemas/MunicipioIbge" },
                  },
                },
              },
            },
          },
          "404": errorResponse("Município não encontrado na tabela IBGE"),
        },
      },
    },
    "/api/nfse/parametros/{codigoMunicipio}": {
      get: {
        tags: ["NFS-e Nacional"],
        summary: "Consulta o convênio de um município",
        description:
          "Consulta `GET /parametros_municipais/{codigoMunicipio}/convenio` na Sefin Nacional. Sem certificado, retorna resposta simulada.",
        operationId: "getParametrosMunicipais",
        parameters: [
          {
            name: "codigoMunicipio",
            in: "path",
            required: true,
            description: "Código IBGE do município (7 dígitos)",
            schema: { type: "string", pattern: "^\\d{7}$", example: "3550308" },
          },
        ],
        responses: {
          "200": {
            description: "Resultado da consulta",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ParametrosMunicipais" },
              },
            },
          },
          "400": errorResponse("Código IBGE do município inválido (esperado 7 dígitos)"),
          "502": errorResponse("Falha na comunicação com a API NFS-e Nacional"),
        },
      },
    },
  },
  components: {
    parameters: {
      NotaId: {
        name: "id",
        in: "path",
        required: true,
        description: "Identificador da nota fiscal",
        schema: { type: "string", format: "uuid" },
      },
      ClienteCnpj: {
        name: "cnpj",
        in: "path",
        required: true,
        description: "CNPJ do cliente (14 dígitos)",
        schema: { type: "string", pattern: "^\\d{14}$", example: "12345678000195" },
      },
    },
    schemas: {
      Ambiente: {
        type: "object",
        required: ["name", "label", "isProduction", "sefinBaseUrl", "adnBaseUrl"],
        properties: {
          name: { type: "string", enum: ["homologacao", "producao"] },
          label: { type: "string", example: "Homologação (Produção Restrita)" },
          isProduction: { type: "boolean" },
          sefinBaseUrl: {
            type: "string",
            format: "uri",
            example: "https://sefin.producaorestrita.nfse.gov.br/SefinNacional",
          },
          adnBaseUrl: {
            type: "string",
            format: "uri",
            example: "https://adn.producaorestrita.nfse.gov.br/contribuintes",
          },
        },
      },
      Health: {
        type: "object",
        required: ["ok", "storageMode", "ambiente", "certificadoConfigurado"],
        properties: {
          ok: { type: "boolean", example: true },
          storageMode: { type: "string", enum: ["supabase", "local"] },
          ambiente: { type: "string", enum: ["homologacao", "producao"] },
          certificadoConfigurado: { type: "boolean" },
        },
      },
      Config: {
        type: "object",
        required: ["ambienteAtivo", "ambientes", "storageMode", "certificadoConfigurado"],
        properties: {
          ambienteAtivo: { $ref: "#/components/schemas/Ambiente" },
          ambientes: {
            type: "array",
            items: { $ref: "#/components/schemas/Ambiente" },
          },
          storageMode: { type: "string", enum: ["supabase", "local"] },
          certificadoConfigurado: { type: "boolean" },
        },
      },
      AlterarAmbienteRequest: {
        type: "object",
        required: ["ambiente"],
        properties: {
          ambiente: { type: "string", enum: ["homologacao", "producao"] },
          confirmarProducao: {
            type: "boolean",
            description: "Obrigatório como `true` para usar produção",
          },
        },
      },
      AlterarAmbienteResponse: {
        type: "object",
        required: ["ok", "ambienteAtivo"],
        properties: {
          ok: { type: "boolean", example: true },
          ambienteAtivo: { $ref: "#/components/schemas/Ambiente" },
        },
      },
      ItemFiscal: {
        type: "object",
        required: ["description", "quantity", "unitPriceCents"],
        properties: {
          description: { type: "string", example: "Consultoria mensal" },
          quantity: { type: "number", exclusiveMinimum: 0, example: 2 },
          unitPriceCents: {
            type: "integer",
            minimum: 0,
            description: "Valor unitário em centavos",
            example: 15050,
          },
        },
      },
      ItemFiscalRequest: {
        type: "object",
        required: ["description", "quantity", "unitPrice"],
        properties: {
          description: { type: "string", maxLength: 2000, example: "Consultoria mensal" },
          quantity: { type: "number", exclusiveMinimum: 0, example: 2 },
          unitPrice: {
            type: "number",
            minimum: 0,
            description: "Valor unitário em reais",
            example: 150.5,
          },
        },
      },
      NovaNotaRequest: {
        type: "object",
        required: ["customerName", "customerTaxId", "issueDate", "taxRatePercent", "items"],
        properties: {
          customerName: {
            type: "string",
            minLength: 2,
            maxLength: 300,
            description: "Nome ou razão social do tomador",
            example: "Maria Silva ME",
          },
          customerTaxId: {
            type: "string",
            description: "CPF (11 dígitos) ou CNPJ (14 dígitos), com ou sem máscara",
            example: "123.456.789-09",
          },
          municipalityCode: {
            type: "string",
            pattern: "^\\d{7}$",
            default: "3547809",
            description: "Código IBGE do município prestador",
          },
          serviceCode: {
            type: "string",
            pattern: "^\\d{6}$",
            example: "010101",
            description:
              "Código de tributação nacional (cTribNac) da lista oficial Anexo B da NFS-e. Consulte `GET /api/nfse/codigos-tributacao`.",
          },
          serviceDescription: {
            type: "string",
            minLength: 5,
            maxLength: 2000,
            description: "Descrição do serviço enviada em xDescServ",
            example: "Referente serviços prestados",
          },
          customerPostalCode: { type: "string", maxLength: 8, example: "12230720" },
          customerStreet: { type: "string", maxLength: 255, example: "Avenida Iguape" },
          customerNumber: { type: "string", maxLength: 60, example: "330" },
          customerDistrict: { type: "string", maxLength: 60, example: "Jardim Satélite" },
          customerMunicipalityCode: { type: "string", maxLength: 7, example: "3549904" },
          issueDate: {
            type: "string",
            format: "date",
            example: "2026-12-20",
          },
          taxRatePercent: {
            type: "number",
            minimum: 0,
            maximum: 100,
            description: "Alíquota ISS em percentual, aplicada sobre o subtotal",
            example: 5,
          },
          items: {
            type: "array",
            minItems: 1,
            items: { $ref: "#/components/schemas/ItemFiscalRequest" },
          },
        },
      },
      Nota: {
        type: "object",
        required: [
          "id",
          "number",
          "environment",
          "customerName",
          "customerTaxId",
          "municipalityCode",
          "serviceCode",
          "issueDate",
          "items",
          "taxRatePercent",
          "subtotalCents",
          "taxCents",
          "totalCents",
          "status",
          "modoSimulado",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          number: { type: "integer", example: 1 },
          environment: { type: "string", enum: ["homologacao", "producao"] },
          customerName: { type: "string" },
          customerTaxId: { type: "string", description: "Somente dígitos" },
          clienteCnpj: {
            type: ["string", "null"],
            description: "CNPJ vinculado à tabela de clientes (quando tomador é PJ)",
          },
          municipalityCode: { type: "string" },
          serviceCode: { type: "string" },
          issueDate: { type: "string", format: "date" },
          items: {
            type: "array",
            items: { $ref: "#/components/schemas/ItemFiscal" },
          },
          taxRatePercent: { type: "number" },
          subtotalCents: { type: "integer" },
          taxCents: { type: "integer" },
          totalCents: { type: "integer" },
          status: { type: "string", enum: ["rascunho", "emitida", "cancelada"] },
          chaveAcesso: {
            type: ["string", "null"],
            description: "Chave de acesso da NFS-e (50 caracteres), após emissão",
          },
          protocolo: { type: ["string", "null"] },
          modoSimulado: {
            type: "boolean",
            description: "Indica que a nota foi gerada sem comunicação real com a Sefin Nacional",
          },
          motivoCancelamento: { type: ["string", "null"] },
          xmlTransmissao: { type: ["string", "null"] },
          xmlRetorno: {
            type: ["string", "null"],
            description: "XML autorizado da NFS-e devolvido pela transmissão, usado na impressão da DANFSE",
          },
          erroTransmissao: {
            type: ["string", "null"],
            description: "Erro da última tentativa de transmissão, armazenado como texto",
          },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      NotaRecebida: {
        type: "object",
        required: [
          "nsu",
          "chaveAcesso",
          "numero",
          "dataEmissao",
          "prestadorNome",
          "prestadorDocumento",
          "valor",
          "status",
          "xml",
        ],
        properties: {
          nsu: { type: "integer" },
          chaveAcesso: { type: "string" },
          numero: { type: "string" },
          dataEmissao: { type: "string" },
          prestadorNome: { type: "string" },
          prestadorDocumento: { type: "string" },
          valor: { type: "number" },
          status: { type: "string", enum: ["recebida", "cancelada"] },
          xml: { type: "string" },
        },
      },
      CargaNotasEmitidas: {
        type: "object",
        required: ["ok", "ambiente", "documentoCertificado", "lidas", "inseridas", "ignoradas", "ultimoNsu", "truncado"],
        properties: {
          ok: { type: "boolean", example: true },
          ambiente: { type: "string", enum: ["homologacao", "producao"] },
          documentoCertificado: { type: "string" },
          lidas: { type: "integer" },
          inseridas: { type: "integer" },
          ignoradas: { type: "integer" },
          ultimoNsu: { type: "integer" },
          truncado: { type: "boolean" },
        },
      },
      ListaNotasRecebidas: {
        type: "object",
        required: ["ok", "documentoCertificado", "ambiente", "ultimoNsu", "truncado", "items"],
        properties: {
          ok: { type: "boolean", example: true },
          documentoCertificado: { type: "string" },
          ambiente: { type: "string", enum: ["homologacao", "producao"] },
          ultimoNsu: { type: "integer" },
          truncado: { type: "boolean" },
          items: { type: "array", items: { $ref: "#/components/schemas/NotaRecebida" } },
        },
      },
      ListaNotas: {
        type: "object",
        required: ["items", "total", "page", "pageSize", "totalPages", "from", "to"],
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/Nota" } },
          total: { type: "integer" },
          page: { type: "integer", example: 1 },
          pageSize: { type: "integer", example: 10 },
          totalPages: { type: "integer", example: 3 },
          from: { type: "integer", description: "Primeiro registro da página", example: 1 },
          to: { type: "integer", description: "Último registro da página", example: 10 },
          summary: {
            type: "object",
            properties: {
              emitidas: { type: "integer" },
              rascunhos: { type: "integer" },
              canceladas: { type: "integer" },
              totalEmitidoCents: { type: "integer" },
            },
          },
        },
      },
      NotaResposta: {
        type: "object",
        required: ["ok", "item"],
        properties: {
          ok: { type: "boolean", example: true },
          item: { $ref: "#/components/schemas/Nota" },
        },
      },
      EmissaoResposta: {
        type: "object",
        required: ["ok", "item", "emission"],
        properties: {
          ok: { type: "boolean", example: true },
          item: { $ref: "#/components/schemas/Nota" },
          emission: {
            type: "object",
            required: ["chaveAcesso", "protocolo", "modoSimulado", "endpointUtilizado"],
            properties: {
              chaveAcesso: { type: "string" },
              protocolo: { type: "string" },
              modoSimulado: { type: "boolean" },
              endpointUtilizado: { type: "string", format: "uri" },
              rawResponse: { description: "Resposta bruta da Sefin Nacional, quando houver" },
            },
          },
        },
      },
      CancelarNotaRequest: {
        type: "object",
        properties: {
          justificativa: {
            type: "string",
            minLength: 15,
            maxLength: 255,
            description: "Motivo do cancelamento, de 15 a 255 caracteres (padrão: mensagem genérica)",
          },
        },
      },
      CancelamentoResposta: {
        type: "object",
        required: ["ok", "item", "cancel"],
        properties: {
          ok: { type: "boolean", example: true },
          item: { $ref: "#/components/schemas/Nota" },
          cancel: {
            type: "object",
            required: ["protocolo", "modoSimulado", "endpointUtilizado"],
            properties: {
              protocolo: { type: "string" },
              modoSimulado: { type: "boolean" },
              endpointUtilizado: { type: "string", format: "uri" },
              rawResponse: {},
            },
          },
        },
      },
      CodigoTributacaoNacional: {
        type: "object",
        required: ["codigo", "item", "subitem", "desdobro", "descricao"],
        properties: {
          codigo: { type: "string", pattern: "^\\d{6}$", example: "010101" },
          item: { type: "string", example: "01" },
          subitem: { type: "string", example: "01" },
          desdobro: { type: "string", example: "01" },
          descricao: {
            type: "string",
            example: "Análise e desenvolvimento de sistemas.",
          },
        },
      },
      ParametrosMunicipais: {
        type: "object",
        required: [
          "ok",
          "codigoMunicipio",
          "convenioAtivo",
          "ambiente",
          "modoSimulado",
          "endpointUtilizado",
          "dados",
        ],
        properties: {
          ok: { type: "boolean", example: true },
          codigoMunicipio: { type: "string", example: "3550308" },
          convenioAtivo: { type: "boolean" },
          ambiente: { type: "string", enum: ["homologacao", "producao"] },
          modoSimulado: { type: "boolean" },
          endpointUtilizado: { type: "string", format: "uri" },
          dados: { description: "Dados retornados pela Sefin Nacional ou mensagem simulada" },
        },
      },
      MunicipioIbge: {
        type: "object",
        required: ["codigo", "nome", "uf", "ufNome"],
        properties: {
          codigo: { type: "string", maxLength: 7, example: "3547809" },
          nome: { type: "string", example: "Santo André" },
          uf: { type: "string", maxLength: 2, example: "SP" },
          ufNome: { type: "string", example: "São Paulo" },
        },
      },
      Cliente: {
        type: "object",
        required: ["cnpj", "nome", "createdAt", "updatedAt"],
        properties: {
          cnpj: { type: "string", maxLength: 14, example: "12345678000195" },
          nome: { type: "string", maxLength: 300, example: "Empresa Exemplo LTDA" },
          cep: { type: ["string", "null"], maxLength: 8, example: "09040010" },
          logradouro: { type: ["string", "null"], maxLength: 255, example: "Rua das Figueiras" },
          numero: { type: ["string", "null"], maxLength: 60, example: "100" },
          bairro: { type: ["string", "null"], maxLength: 60, example: "Jardim" },
          municipio: { type: ["string", "null"], maxLength: 7, example: "3547809" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      NovoClienteRequest: {
        type: "object",
        required: ["cnpj", "nome", "cep", "logradouro", "numero", "bairro", "municipio"],
        properties: {
          cnpj: { type: "string", maxLength: 18, example: "12.345.678/0001-95" },
          nome: { type: "string", minLength: 2, maxLength: 300, example: "Empresa Exemplo LTDA" },
          cep: { type: "string", maxLength: 9, example: "09040-010" },
          logradouro: { type: "string", maxLength: 255, example: "Rua das Figueiras" },
          numero: { type: "string", maxLength: 60, example: "100" },
          bairro: { type: "string", maxLength: 60, example: "Jardim" },
          municipio: { type: "string", maxLength: 7, example: "3547809" },
        },
      },
      AtualizarClienteRequest: {
        type: "object",
        required: ["nome", "cep", "logradouro", "numero", "bairro", "municipio"],
        properties: {
          nome: { type: "string", minLength: 2, maxLength: 300, example: "Empresa Exemplo S/A" },
          cep: { type: "string", maxLength: 9, example: "09040-010" },
          logradouro: { type: "string", maxLength: 255, example: "Rua das Figueiras" },
          numero: { type: "string", maxLength: 60, example: "100" },
          bairro: { type: "string", maxLength: 60, example: "Jardim" },
          municipio: { type: "string", maxLength: 7, example: "3547809" },
        },
      },
      ListaClientes: {
        type: "object",
        required: ["items", "total", "page", "pageSize", "totalPages", "from", "to"],
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/Cliente" } },
          total: { type: "integer" },
          page: { type: "integer", example: 1 },
          pageSize: { type: "integer", example: 10 },
          totalPages: { type: "integer", example: 2 },
          from: { type: "integer", example: 1 },
          to: { type: "integer", example: 10 },
        },
      },
      ClienteResposta: {
        type: "object",
        required: ["ok", "item"],
        properties: {
          ok: { type: "boolean", example: true },
          item: { $ref: "#/components/schemas/Cliente" },
        },
      },
      Sucesso: {
        type: "object",
        required: ["ok"],
        properties: { ok: { type: "boolean", example: true } },
      },
      ErroResposta: {
        type: "object",
        required: ["ok", "error"],
        properties: {
          ok: { type: "boolean", example: false },
          error: { type: "string", example: "Nota não encontrada." },
        },
      },
    },
  },
} as const;
