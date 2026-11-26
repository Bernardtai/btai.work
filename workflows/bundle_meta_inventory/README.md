# bundle_meta_inventory

依 approach-direction 契約處理 metafile.json 並交付 bund…

## What it does

The agent needs workflow bundle_meta_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/bundle_meta_inventory/workflow.zip` and verify `sha256` matches the catalog (`20024793374a59ada4f077e3899b94050fd64d2b6aaa940fe57ff598aed02c5c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/bundle_meta_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
