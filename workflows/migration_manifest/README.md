# migration_manifest

依 approach-direction 契約處理 input.json 並交付 migrati…

## What it does

The agent needs workflow migration_manifest.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/migration_manifest/workflow.zip` and verify `sha256` matches the catalog (`2ef57e226db578a660cfeceda75bdc85dd82843755373e5539efaab8d0dba2a8`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/migration_manifest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
