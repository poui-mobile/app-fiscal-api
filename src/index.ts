import { serve } from "@hono/node-server";

import app from "./app.js";
import { loadNfseEnvironment } from "./nfse/environments.js";
import { getStorageMode } from "./store/repository.js";

const port = Number(process.env.PORT ?? 4732);
const env = loadNfseEnvironment();

serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => {
  console.log(
    `[gestao-fiscal-backend] rodando em http://127.0.0.1:${port} (ambiente=${env.name}, storage=${getStorageMode()})`,
  );
});
