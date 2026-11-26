# compose_inventory

依 approach-direction 契約處理 compose.yaml 並交付 compo…

## What it does

The agent needs workflow compose_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/compose_inventory/workflow.zip` and verify `sha256` matches the catalog (`b6f39571a02197b82cfcdcdf4b7ae6eb63535ca2f65519902e9b632cc818940d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/compose_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
