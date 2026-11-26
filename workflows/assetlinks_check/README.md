# assetlinks_check

依 approach-direction 契約處理 assetlinks.json 並交付 as…

## What it does

The agent needs workflow assetlinks_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/assetlinks_check/workflow.zip` and verify `sha256` matches the catalog (`65439317dfb1788d067f9122dcc416c653fd073635f0337504dea475543edc8a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/assetlinks_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
