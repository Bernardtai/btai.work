# hosting_config_inventory

依 approach-direction 契約處理 fly.toml 並交付 hosting_c…

## What it does

The agent needs workflow hosting_config_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/hosting_config_inventory/workflow.zip` and verify `sha256` matches the catalog (`d3f7c464abf125ce9d6200785a6ed40fd4b5a08988ee57965a8b997b86a1bc59`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/hosting_config_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
