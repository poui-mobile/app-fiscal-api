# app-fiscal-api

Backend em TypeScript (Hono + Supabase) para gestão de notas fiscais com integração às APIs do Padrão Nacional da NFS-e (Sefin Nacional e ADN Contribuintes), com suporte a ambientes de **homologação** (produção restrita) e **produção**.

## Endpoints

- `GET /api/health` — status da API, modo de armazenamento (`supabase` ou `local`), ambiente ativo e status do certificado.
- `GET /api/config` — ambiente NFS-e ativo e lista de ambientes disponíveis.
- `PUT /api/config/ambiente` — alterna entre `homologacao` e `producao` (exige `{ "ambiente": "producao", "confirmarProducao": true }`).
- `GET /api/notas` — lista as notas do ambiente selecionado (`?status=`, `?search=`, `?dataInicial=`, `?dataFinal=`, `?ordenacao=emissao_numero|numero`, `?page=` e `?pageSize=`). Sem página, retorna todos os registros desse ambiente.
- `GET /api/notas/recebidas` — consulta no ADN, com o certificado ativo, as NFS-e em que o titular do certificado figura como tomador.
- `POST /api/notas/carregar-api` — lê no ADN as NFS-e emitidas pelo titular do certificado no ambiente configurado e insere na tabela as chaves que ainda não existem.
- `POST /api/notas` — cria nota em rascunho.
- `POST /api/notas/:id/emitir` — gera DPS XML (gzip + base64) e emite via Sefin Nacional (`POST /nfse`), com fallback simulado quando não há certificado configurado. Se o envio falhar, o XML e o erro da tentativa ficam gravados na nota. O XML autorizado devolvido pela Sefin fica em `xml_retorno`.
- `GET /api/notas/:id/danfse` — gera o PDF da DANFSE a partir de `xml_retorno`. Aceita `situacao=0` (válida), `1` (substituída) ou `2` (cancelada). Sem o parâmetro, nota cancelada usa `2`.
- `POST /api/notas/:id/cancelar` — monta o XML `pedRegEvento` em UTF-8, assina o pedido e envia o evento de cancelamento (`POST /nfse/{chaveAcesso}/eventos`).
- `DELETE /api/notas/:id` — exclui rascunho.
- `GET /api/nfse/parametros/:codigoMunicipio` — consulta parâmetros de convênio municipal (`GET /parametros_municipais/{codigoMunicipio}/convenio`).
- `GET /api/nfse/municipios` — lista municípios IBGE (`?search=`, `?page=`, `?pageSize=`).
- `GET /api/nfse/municipios/:codigo` — consulta um município pelo código IBGE.
- `GET/POST/PUT /api/clientes` — cadastro com CEP, logradouro, número, bairro e município. A listagem aceita `?page=` e `?pageSize=`.

## Ambientes NFS-e Nacional

| Ambiente | `NFSE_AMBIENTE` | Sefin Nacional | ADN Contribuintes |
| --- | --- | --- | --- |
| Homologação (Produção Restrita) | `homologacao` (padrão) | `https://sefin.producaorestrita.nfse.gov.br/SefinNacional` | `https://adn.producaorestrita.nfse.gov.br/contribuintes` |
| Produção | `producao` | `https://sefin.nfse.gov.br/SefinNacional` | `https://adn.nfse.gov.br/contribuintes` |

## Banco de dados (Supabase)

As migrações em `supabase/migrations/` são aplicadas no build da Vercel quando `DATABASE_URL` está configurada. Os campos de cadastro de clientes e notas usam `varchar` com o tamanho máximo do leiaute da NFS-e. Sem `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`, a API usa armazenamento local em `data/documents.json`.

## Como rodar

```bash
cp .env.example .env
npm install
npm run dev
```

Build de produção:

```bash
npm run build
npm start
```
