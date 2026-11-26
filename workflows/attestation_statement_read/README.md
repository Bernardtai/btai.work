# attestation_statement_read

依 approach-direction 契約處理 attestation.json 並交付 a…

## What it does

The agent needs workflow attestation_statement_read.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/attestation_statement_read/workflow.zip` and verify `sha256` matches the catalog (`92ccc0c5bb2bd0606ba45d0ee4fbab9c4379bc80a0f4131150f881ab1881d4e1`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/attestation_statement_read/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
