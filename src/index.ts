import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";

import {
  cancelarNfseNacional,
  consultarParametrosMunicipais,
  emitirNfseNacional,
} from "./nfse/client.js";
import {
  hasCertificateConfigured,
  loadNfseEnvironment,
  NFSE_ENVIRONMENTS,
  parseNfseEnvironment,
  type NfseEnvironment,
} from "./nfse/environments.js";
import {
  createDocument,
  deleteDocument,
  findDocumentById,
  getStorageMode,
  listDocuments,
  updateDocument,
} from "./store/repository.js";
import { validateDocumentInput, type DocumentInput } from "./types.js";

const app = new Hono();

let activeEnvironment: NfseEnvironment = loadNfseEnvironment();

app.use(
  "/api/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  }),
);

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    storageMode: getStorageMode(),
    ambiente: activeEnvironment.name,
    certificadoConfigurado: hasCertificateConfigured(),
  });
});

app.get("/api/config", (c) => {
  return c.json({
    ambienteAtivo: activeEnvironment,
    ambientes: Object.values(NFSE_ENVIRONMENTS),
    storageMode: getStorageMode(),
    certificadoConfigurado: hasCertificateConfigured(),
  });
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
    activeEnvironment = parseNfseEnvironment(body.ambiente, envOverride);
    return c.json({
      ok: true,
      ambienteAtivo: activeEnvironment,
    });
  } catch (error) {
    return c.json(
      { ok: false, error: (error as Error).message },
      400,
    );
  }
});

app.get("/api/notas", async (c) => {
  const status = c.req.query("status");
  const search = c.req.query("search");
  const notas = await listDocuments({ status, search });
  return c.json({ items: notas, total: notas.length });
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

  const created = await createDocument(body, activeEnvironment.name);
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
    const emission = await emitirNfseNacional(doc, activeEnvironment);
    const updated = await updateDocument(id, {
      status: "emitida",
      environment: activeEnvironment.name,
      chaveAcesso: emission.chaveAcesso,
      protocolo: emission.protocolo,
      modoSimulado: emission.modoSimulado,
    });
    return c.json({ ok: true, item: updated, emission });
  } catch (error) {
    return c.json(
      { ok: false, error: (error as Error).message },
      502,
    );
  }
});

app.post("/api/notas/:id/cancelar", async (c) => {
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    justificativa?: string;
  };
  const justificativa =
    body.justificativa?.trim() || "Cancelamento solicitado pelo emitente.";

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
    return c.json(
      { ok: false, error: (error as Error).message },
      502,
    );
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

app.get("/api/nfse/parametros/:codigoMunicipio", async (c) => {
  const codigoMunicipio = c.req.param("codigoMunicipio");
  try {
    const result = await consultarParametrosMunicipais(
      codigoMunicipio,
      activeEnvironment,
    );
    return c.json({ ok: true, ...result });
  } catch (error) {
    return c.json(
      { ok: false, error: (error as Error).message },
      502,
    );
  }
});

const port = Number(process.env.PORT ?? 4732);

serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => {
  console.log(
    `[gestao-fiscal-backend] rodando em http://127.0.0.1:${port} (ambiente=${activeEnvironment.name}, storage=${getStorageMode()})`,
  );
});
