# release_asset_index

依 approach-direction 契約處理 release.json 並交付 relea…

## What it does

The agent needs workflow release_asset_index.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/release_asset_index/workflow.zip` and verify `sha256` matches the catalog (`12ac24909fb5a1c79488fd542ecf7a86f635f148d6bf37c80c217ec659554731`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/release_asset_index/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
