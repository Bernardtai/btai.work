# assetlinks_emit

依 approach-direction 契約處理 statements.json 並交付 as…

## What it does

The agent needs workflow assetlinks_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/assetlinks_emit/workflow.zip` and verify `sha256` matches the catalog (`85e23f4edd6eea61c0011d2b1e13efe7f174d447116cfa5dbb0b2fcf324109a9`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/assetlinks_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
