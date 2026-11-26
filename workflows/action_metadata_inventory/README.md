# action_metadata_inventory

依 approach-direction 契約處理 action.yml 並交付 action_…

## What it does

The agent needs workflow action_metadata_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/action_metadata_inventory/workflow.zip` and verify `sha256` matches the catalog (`bc439f27a6856e8d3c94aa75a329bf0ac663f6599bd7f3ea04f53829ac109dc0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/action_metadata_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
