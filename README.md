# app-fiscal-api

Backend em TypeScript (Hono + Supabase) para gestão de notas fiscais com integração às APIs do Padrão Nacional da NFS-e (Sefin Nacional e ADN Contribuintes), com suporte a ambientes de **homologação** (produção restrita) e **produção**.

## Endpoints

- `GET /api/health` — status da API, modo de armazenamento (`supabase` ou `local`), ambiente ativo e status do certificado.
- `GET /api/config` — ambiente NFS-e ativo e lista de ambientes disponíveis.
- `PUT /api/config/ambiente` — alterna entre `homologacao` e `producao` (exige `{ "ambiente": "producao", "confirmarProducao": true }`).
- `GET /api/notas` — lista notas (`?status=` e `?search=`).
- `POST /api/notas` — cria nota em rascunho.
- `POST /api/notas/:id/emitir` — gera DPS XML (gzip + base64) e emite via Sefin Nacional (`POST /nfse`), com fallback simulado quando não há certificado configurado.
- `POST /api/notas/:id/cancelar` — envia evento de cancelamento (`POST /nfse/{chaveAcesso}/eventos`).
- `DELETE /api/notas/:id` — exclui rascunho.
- `GET /api/nfse/parametros/:codigoMunicipio` — consulta parâmetros de convênio municipal (`GET /parametros_municipais/{codigoMunicipio}/convenio`).

## Ambientes NFS-e Nacional

| Ambiente | `NFSE_AMBIENTE` | Sefin Nacional | ADN Contribuintes |
| --- | --- | --- | --- |
| Homologação (Produção Restrita) | `homologacao` (padrão) | `https://sefin.producaorestrita.nfse.gov.br/SefinNacional` | `https://adn.producaorestrita.nfse.gov.br/contribuintes` |
| Produção | `producao` | `https://sefin.nfse.gov.br/SefinNacional` | `https://adn.nfse.gov.br/contribuintes` |

## Banco de dados (Supabase)

Execute a migração em `supabase/migrations/001_create_nfse_tables.sql` no seu projeto Supabase e configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`. Sem essas variáveis, a API usa armazenamento local em `data/documents.json`.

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
