# schema_diff

比對兩份 Schema/OpenAPI 的 breaking 變更

## What it does

The agent has two JSON Schema or OpenAPI documents and needs breaking change report.

## What it does not do

不產生伺服器

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/schema_diff/workflow.zip` and verify `sha256` matches the catalog (`8f12d647c5b56913b1c432f4c3259904d5a436ed944e42c0e6b7cc0a43244c5f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/schema_diff/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
