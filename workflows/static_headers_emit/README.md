# static_headers_emit

依 approach-direction 契約處理 headers.json 並交付 heade…

## What it does

The agent needs workflow static_headers_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/static_headers_emit/workflow.zip` and verify `sha256` matches the catalog (`3bfd78bcff5ddde0eab8dd2594677360728ebc493954fcde201713d70da7b9d6`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/static_headers_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
