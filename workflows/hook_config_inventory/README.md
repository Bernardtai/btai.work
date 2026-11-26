# hook_config_inventory

依 approach-direction 契約處理 .pre-commit-config.yam…

## What it does

The agent needs workflow hook_config_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/hook_config_inventory/workflow.zip` and verify `sha256` matches the catalog (`cff72facd661355ea72bfac73fcc1f9f8b4bf1464974c6e17d4a797227a02ed4`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/hook_config_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
