import { Hono } from "hono";
import { cors } from "hono/cors";

import {
  cancelarNfseNacional,
  consultarParametrosMunicipais,
  consultarXmlRetornoNfse,
  emitirNfseNacional,
  NfseTransmissionError,
} from "./nfse/client.js";
import { gerarPdfDeXml } from "./danfse/index.js";
import { consultarNotasRecebidas } from "./nfse/recebidas.js";
import { consultarNotasEmitidas } from "./nfse/emitidas.js";
import {
  findCodigoTributacao,
  listCodigosTributacao,
} from "./nfse/codigos-tributacao.js";
import { findMunicipio, listMunicipios } from "./nfse/municipios.js";
import { paginateItems } from "./pagination.js";
import {
  hasCertificateConfigured,
  loadNfseEnvironment,
  NFSE_ENVIRONMENTS,
  parseNfseEnvironment,
  type NfseEnvironment,
} from "./nfse/environments.js";
import {
  createCliente,
  deleteCliente,
  findClienteByCnpj,
  listClientes,
  updateCliente,
} from "./store/clientes-repository.js";
import {
  deleteCertificado,
  getCertificadoStatus,
  saveCertificado,
} from "./store/certificado-store.js";
import {
  getActiveEnvironment,
  getDefaultMunicipalityCode,
  saveActiveEnvironment,
  saveDefaultMunicipalityCode,
} from "./store/ambiente-store.js";
import {
  createDocument,
  deleteDocument,
  findDocumentById,
  getStorageMode,
  insertImportedDocuments,
  listDocuments,
  updateDocument,
} from "./store/repository.js";
import {
  validateClienteInput,
  validateDocumentInput,
  type ClienteInput,
  type DocumentInput,
} from "./types.js";
import { openApiSpec } from "./openapi.js";

const app = new Hono();

app.use(
  "/api/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  }),
);

app.get("/api/health", async (c) => {
  const [activeEnvironment, certStatus] = await Promise.all([
    getActiveEnvironment(),
    getCertificadoStatus(),
  ]);
  return c.json({
    ok: true,
    storageMode: getStorageMode(),
    ambiente: activeEnvironment.name,
    certificadoConfigurado: certStatus.configurado,
  });
});

app.get("/api/config", async (c) => {
  const [activeEnvironment, certStatus, municipioPadrao] = await Promise.all([
    getActiveEnvironment(),
    getCertificadoStatus(),
    getDefaultMunicipalityCode(),
  ]);
  return c.json({
    ambienteAtivo: activeEnvironment,
    ambientes: Object.values(NFSE_ENVIRONMENTS),
    storageMode: getStorageMode(),
    certificadoConfigurado: certStatus.configurado,
    certificado: certStatus,
    municipioPadrao,
  });
});

app.put("/api/config/municipio", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    codigoMunicipio?: string;
  } | null;
  try {
    const municipioPadrao = await saveDefaultMunicipalityCode(
      body?.codigoMunicipio ?? "",
    );
    return c.json({ ok: true, municipioPadrao });
  } catch (error) {
    return c.json({ ok: false, error: (error as Error).message }, 400);
  }
});

app.get("/api/config/certificado", async (c) => {
  const status = await getCertificadoStatus();
  return c.json({ ok: true, ...status });
});

app.post("/api/config/certificado", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    pfxBase64?: string;
    senha?: string;
    nomeArquivo?: string;
  } | null;

  if (!body?.pfxBase64?.trim()) {
    return c.json(
      { ok: false, error: "Envie o arquivo do certificado (.pfx ou .p12) em base64." },
      400,
    );
  }
  if (!body?.senha) {
    return c.json(
      { ok: false, error: "Informe a senha do certificado digital." },
      400,
    );
  }

  const status = await saveCertificado({
    pfxBase64: body.pfxBase64,
    senha: body.senha,
    nomeArquivo: body.nomeArquivo,
  });
  return c.json({ ok: true, ...status });
});

app.delete("/api/config/certificado", async (c) => {
  await deleteCertificado();
  const status = await getCertificadoStatus();
  return c.json({ ok: true, ...status });
});

app.put("/api/config/ambiente", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    ambiente?: string;
    confirmarProducao?: boolean;
  };

  try {
    const envOverride = {
      ...process.env,
      NFSE_CONFIRMAR_PRODUCAO: body.confirmarProducao
        ? "true"
        : process.env.NFSE_CONFIRMAR_PRODUCAO,
    };
    const parsed = parseNfseEnvironment(body.ambiente, envOverride);
    const activeEnvironment = await saveActiveEnvironment(parsed);
    return c.json({
      ok: true,
      ambienteAtivo: activeEnvironment,
    });
  } catch (error) {
    return c.json({ ok: false, error: (error as Error).message }, 400);
  }
});

app.post("/api/notas/carregar-api", async (c) => {
  try {
    const activeEnvironment = await getActiveEnvironment();
    const consulta = await consultarNotasEmitidas(activeEnvironment);
    const resultado = await insertImportedDocuments(consulta.items);
    return c.json({
      ok: true,
      ambiente: consulta.ambiente,
      documentoCertificado: consulta.documentoCertificado,
      lidas: consulta.items.length,
      inseridas: resultado.inseridas,
      ignoradas: resultado.ignoradas,
      ultimoNsu: consulta.ultimoNsu,
      truncado: consulta.truncado,
    });
  } catch (error) {
    const message = (error as Error).message;
    const status = message.includes("certificado") ? 400 : 502;
    return c.json({ ok: false, error: message }, status);
  }
});

app.get("/api/notas/recebidas", async (c) => {
  try {
    const activeEnvironment = await getActiveEnvironment();
    const consulta = await consultarNotasRecebidas(activeEnvironment);
    return c.json({ ok: true, ...consulta });
  } catch (error) {
    const message = (error as Error).message;
    const status = message.includes("certificado") ? 400 : 502;
    return c.json({ ok: false, error: message }, status);
  }
});

function dataIso(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

app.get("/api/notas", async (c) => {
  const status = c.req.query("status");
  const search = c.req.query("search");
  const dataInicial = dataIso(c.req.query("dataInicial"));
  const dataFinal = dataIso(c.req.query("dataFinal"));
  const ordenacao = c.req.query("ordenacao") === "emissao_numero" ? "emissao_numero" : "numero";
  if (dataInicial === "" || dataFinal === "") {
    return c.json({ ok: false, error: "Informe as datas no formato AAAA-MM-DD." }, 400);
  }
  if (dataInicial && dataFinal && dataInicial > dataFinal) {
    return c.json({ ok: false, error: "A data inicial não pode ser posterior à data final." }, 400);
  }
  const activeEnvironment = await getActiveEnvironment();
  const notas = await listDocuments({
    status,
    search,
    dataInicial,
    dataFinal,
    ordenacao,
    environment: activeEnvironment.name,
  });
  const page = paginateItems(notas, c.req.query("page"), c.req.query("pageSize"));
  return c.json({
    ...page,
    summary: {
      emitidas: notas.filter((nota) => nota.status === "emitida").length,
      rascunhos: notas.filter((nota) => nota.status === "rascunho").length,
      canceladas: notas.filter((nota) => nota.status === "cancelada").length,
      totalEmitidoCents: notas
        .filter((nota) => nota.status === "emitida")
        .reduce((sum, nota) => sum + nota.totalCents, 0),
    },
  });
});

app.post("/api/notas", async (c) => {
  const body = (await c.req.json().catch(() => null)) as DocumentInput | null;
  if (!body) {
    return c.json({ ok: false, error: "Payload JSON inválido." }, 400);
  }

  const validationError = validateDocumentInput(body);
  if (validationError) {
    return c.json({ ok: false, error: validationError }, 400);
  }

  const [activeEnvironment, defaultMunicipality] = await Promise.all([
    getActiveEnvironment(),
    getDefaultMunicipalityCode(),
  ]);
  const municipalityCode =
    body.municipalityCode?.replace(/\D/g, "") || defaultMunicipality;
  if (/^\d{7}$/.test(municipalityCode)) {
    await saveDefaultMunicipalityCode(municipalityCode).catch(() => undefined);
  }
  const created = await createDocument(
    { ...body, municipalityCode },
    activeEnvironment.name,
  );
  return c.json({ ok: true, item: created }, 201);
});

app.post("/api/notas/:id/emitir", async (c) => {
  const id = c.req.param("id");
  const doc = await findDocumentById(id);
  if (!doc) {
    return c.json({ ok: false, error: "Nota não encontrada." }, 404);
  }
  if (doc.status !== "rascunho") {
    return c.json(
      { ok: false, error: "Apenas notas em rascunho podem ser emitidas." },
      400,
    );
  }

  try {
    const activeEnvironment = await getActiveEnvironment();
    const emission = await emitirNfseNacional(doc, activeEnvironment);
    const updated = await updateDocument(id, {
      status: "emitida",
      environment: activeEnvironment.name,
      chaveAcesso: emission.chaveAcesso,
      protocolo: emission.protocolo,
      modoSimulado: emission.modoSimulado,
      xmlTransmissao: emission.xmlTransmissao,
      xmlRetorno: emission.xmlRetorno,
      erroTransmissao: null,
    });
    return c.json({ ok: true, item: updated, emission });
  } catch (error) {
    const message = (error as Error).message;
    const xmlTransmissao =
      error instanceof NfseTransmissionError ? error.xmlTransmissao : null;
    await updateDocument(id, {
      erroTransmissao: message,
      ...(xmlTransmissao ? { xmlTransmissao } : {}),
    }).catch(() => undefined);
    return c.json({ ok: false, error: message, xmlTransmissao, erroTransmissao: message }, 502);
  }
});

app.post("/api/notas/:id/cancelar", async (c) => {
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    justificativa?: string;
  };
  const justificativa =
    body.justificativa?.trim() || "Cancelamento solicitado pelo emitente.";
  if (justificativa.length < 15 || justificativa.length > 255) {
    return c.json(
      {
        ok: false,
        error: "A justificativa do cancelamento deve ter entre 15 e 255 caracteres.",
      },
      400,
    );
  }

  const doc = await findDocumentById(id);
  if (!doc) {
    return c.json({ ok: false, error: "Nota não encontrada." }, 404);
  }
  if (doc.status !== "emitida") {
    return c.json(
      { ok: false, error: "Apenas notas emitidas podem ser canceladas." },
      400,
    );
  }

  try {
    const activeEnvironment = await getActiveEnvironment();
    const cancel = await cancelarNfseNacional(
      doc,
      activeEnvironment,
      justificativa,
    );
    const updated = await updateDocument(id, {
      status: "cancelada",
      motivoCancelamento: justificativa,
      protocolo: cancel.protocolo,
    });
    return c.json({ ok: true, item: updated, cancel });
  } catch (error) {
    return c.json({ ok: false, error: (error as Error).message }, 502);
  }
});

app.get("/api/notas/:id/danfse", async (c) => {
  const id = c.req.param("id");
  const doc = await findDocumentById(id);
  if (!doc) {
    return c.json({ ok: false, error: "Nota não encontrada." }, 404);
  }
  if (doc.status !== "emitida" && doc.status !== "cancelada") {
    return c.json(
      { ok: false, error: "A DANFSE só pode ser impressa para nota emitida ou cancelada." },
      400,
    );
  }

  const situacaoParam = c.req.query("situacao");
  const situacao =
    situacaoParam === undefined || situacaoParam === ""
      ? doc.status === "cancelada"
        ? 2
        : 0
      : Number(situacaoParam);
  if (situacao !== 0 && situacao !== 1 && situacao !== 2) {
    return c.json(
      { ok: false, error: "O parâmetro situacao deve ser 0, 1 ou 2." },
      400,
    );
  }

  try {
    let xmlRetorno = doc.xmlRetorno?.trim() || "";
    if (!xmlRetorno.includes("<NFSe")) {
      if (doc.modoSimulado || !doc.chaveAcesso) {
        return c.json(
          {
            ok: false,
            error: "A nota não possui XML de retorno da transmissão para imprimir a DANFSE.",
          },
          400,
        );
      }
      const environment =
        NFSE_ENVIRONMENTS[doc.environment] ?? (await getActiveEnvironment());
      xmlRetorno = await consultarXmlRetornoNfse(doc.chaveAcesso, environment);
      await updateDocument(id, { xmlRetorno });
    }

    const pdf = await gerarPdfDeXml(xmlRetorno, { situacao });
    const filename = `danfse-${String(doc.number).padStart(6, "0")}.pdf`;
    return new Response(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "X-Danfse-Situacao": String(situacao),
      },
    });
  } catch (error) {
    return c.json({ ok: false, error: (error as Error).message }, 502);
  }
});

app.delete("/api/notas/:id", async (c) => {
  const id = c.req.param("id");
  const doc = await findDocumentById(id);
  if (!doc) {
    return c.json({ ok: false, error: "Nota não encontrada." }, 404);
  }
  if (doc.status !== "rascunho") {
    return c.json(
      { ok: false, error: "Apenas rascunhos podem ser excluídos." },
      400,
    );
  }

  await deleteDocument(id);
  return c.json({ ok: true });
});

app.get("/api/nfse/codigos-tributacao", (c) => {
  const search = c.req.query("search");
  const items = listCodigosTributacao(search);
  return c.json({ items, total: items.length });
});

app.get("/api/nfse/codigos-tributacao/:codigo", (c) => {
  const item = findCodigoTributacao(c.req.param("codigo"));
  if (!item) {
    return c.json(
      { ok: false, error: "Código de tributação nacional não encontrado na lista oficial." },
      404,
    );
  }
  return c.json({ ok: true, item });
});

app.get("/api/nfse/municipios", (c) => {
  const search = c.req.query("search");
  const page = Number(c.req.query("page") ?? "1");
  const pageSize = Number(c.req.query("pageSize") ?? "20");
  const result = listMunicipios(search, page, pageSize);
  return c.json(result);
});

app.get("/api/nfse/municipios/:codigo", (c) => {
  const item = findMunicipio(c.req.param("codigo"));
  if (!item) {
    return c.json({ ok: false, error: "Município não encontrado na tabela IBGE." }, 404);
  }
  return c.json({ ok: true, item });
});

app.get("/api/nfse/parametros/:codigoMunicipio", async (c) => {
  const codigoMunicipio = c.req.param("codigoMunicipio");
  if (!/^\d{7}$/.test(codigoMunicipio)) {
    return c.json(
      { ok: false, error: "O código IBGE do município deve ter 7 dígitos." },
      400,
    );
  }
  try {
    const activeEnvironment = await getActiveEnvironment();
    const result = await consultarParametrosMunicipais(
      codigoMunicipio,
      activeEnvironment,
    );
    return c.json({ ok: true, ...result });
  } catch (error) {
    return c.json({ ok: false, error: (error as Error).message }, 502);
  }
});

app.get("/api/clientes", async (c) => {
  const search = c.req.query("search");
  const clientes = await listClientes(search);
  return c.json(paginateItems(clientes, c.req.query("page"), c.req.query("pageSize")));
});

app.get("/api/clientes/:cnpj", async (c) => {
  const cnpj = c.req.param("cnpj").replace(/\D/g, "");
  if (cnpj.length !== 11 && cnpj.length !== 14) {
    return c.json({ ok: false, error: "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido." }, 400);
  }
  const cliente = await findClienteByCnpj(cnpj);
  if (!cliente) {
    return c.json({ ok: false, error: "Cliente não encontrado." }, 404);
  }
  return c.json({ ok: true, item: cliente });
});

app.post("/api/clientes", async (c) => {
  const body = (await c.req.json().catch(() => null)) as ClienteInput | null;
  if (!body) {
    return c.json({ ok: false, error: "Payload JSON inválido." }, 400);
  }
  const validationError = validateClienteInput(body);
  if (validationError) {
    return c.json({ ok: false, error: validationError }, 400);
  }

  const existing = await findClienteByCnpj(body.cnpj);
  if (existing) {
    return c.json(
      { ok: false, error: "Já existe um cliente cadastrado com este CPF/CNPJ." },
      409,
    );
  }

  const created = await createCliente(body);
  return c.json({ ok: true, item: created }, 201);
});

app.put("/api/clientes/:cnpj", async (c) => {
  const cnpj = c.req.param("cnpj").replace(/\D/g, "");
  if (cnpj.length !== 11 && cnpj.length !== 14) {
    return c.json({ ok: false, error: "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido." }, 400);
  }
  const body = (await c.req.json().catch(() => null)) as ClienteInput | null;
  if (!body) {
    return c.json({ ok: false, error: "Payload JSON inválido." }, 400);
  }
  const validationError = validateClienteInput({ ...body, cnpj });
  if (validationError) {
    return c.json({ ok: false, error: validationError }, 400);
  }

  const updated = await updateCliente(cnpj, body);
  if (!updated) {
    return c.json({ ok: false, error: "Cliente não encontrado." }, 404);
  }
  return c.json({ ok: true, item: updated });
});

app.delete("/api/clientes/:cnpj", async (c) => {
  const cnpj = c.req.param("cnpj").replace(/\D/g, "");
  if (cnpj.length !== 11 && cnpj.length !== 14) {
    return c.json({ ok: false, error: "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido." }, 400);
  }
  const existing = await findClienteByCnpj(cnpj);
  if (!existing) {
    return c.json({ ok: false, error: "Cliente não encontrado." }, 404);
  }
  await deleteCliente(cnpj);
  return c.json({ ok: true });
});

app.get("/api/openapi.json", (c) => c.json(openApiSpec));

app.get("/api/docs", (c) => {
  return c.html(`<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>App Fiscal API — Documentação</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#swagger-ui" });
    </script>
  </body>
</html>`);
});

export default app;
