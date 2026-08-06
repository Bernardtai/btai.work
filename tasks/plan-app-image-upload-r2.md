# Plan: `/app` image upload → Cloudflare R2 (real path)

> **Status**: Fixed 2026-07-30  
> **Symptom**: Home `/app` paperclip (and chat attach) did nothing / never hit Worker+R2

---

## Root cause

1. **UI noop** — `TaskPromptCard` and `ChatScreen` paperclip buttons had no `onClick` / file input.
2. **ShowcasePromptInput** (My Crew) only stored local filenames (`att-*`), never called upload APIs.
3. Backend was already real: `POST /v1/assets/upload-intents` → `PUT /v1/assets/:id/upload` (R2) → `POST …/complete` → `GET …/download`. `RunPage` already used `uploadFile`.

No upload outbox (CONTEXT): upload is synchronous request path, not sync mutations.

---

## Fix

| Area | Change |
|------|--------|
| Worker `complete` | Fail closed if R2 object missing (`409 ASSET_OBJECT_MISSING`) |
| `uploadFile` | Infer MIME; return full `Asset` (incl. `download_url`); `fetchAssetBytes` / `downloadAsset` |
| `useCloudAttachments` | Shared Home/chat picker → intent → PUT → complete |
| Home `TaskPromptCard` | Real attach; pass `assetIds` into chat session |
| Chat `ChatScreen` | Real attach; `CrewPlanCard` passes `asset_ids` into Quote/Task |
| Env | Document `VITE_API_URL` (default `http://localhost:8787/v1`); Worker `PUBLIC_API_URL` + R2 binding `ASSETS` |

---

## Local env (no secrets)

| Var | Where | Purpose |
|-----|--------|---------|
| `VITE_API_URL` | `apps/web/.env` (optional) | Defaults to `http://localhost:8787/v1` |
| `PUBLIC_API_URL` | root `.env` / wrangler | Must be `http://localhost:8787` so `upload_url` points at Worker |
| `PUBLIC_APP_URL` | root `.env` | CORS origin `http://localhost:5173` |
| R2 | `wrangler.jsonc` `ASSETS` → `btai-work-v2-assets` | Local mode via `wrangler dev` (no separate mock store) |

Dev: `npm run dev` (Worker :8787) + `npm run dev --prefix apps/web` (:5173). Auth cookie required (`credentials: 'include'`).

---

## E2E path (manual)

1. Sign in at `/app`.
2. Paperclip → pick JPG/PNG → toast 「uploaded」; chip shows filename.
3. Network: `upload-intents` → `PUT …/upload` → `complete` (all :8787).
4. Start planning → chat; Run crew with image → Quote/Task include `asset_ids`.
5. Download result via `GET /v1/artifacts/:id/download` (existing). Asset re-fetch: `GET /v1/assets/:id/download`.

---

## Tests

```bash
npx vitest run worker/src/assets/assets.test.ts apps/web/src/lib/assetUpload.test.ts
```
