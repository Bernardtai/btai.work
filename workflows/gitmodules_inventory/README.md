# gitmodules_inventory

依 approach-direction 契約處理 .gitmodules 並交付 gitmod…

## What it does

The agent needs workflow gitmodules_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gitmodules_inventory/workflow.zip` and verify `sha256` matches the catalog (`990585236c7175633f2cf52fe733f5bf00f04f21ace8dfab6155ba747071b730`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gitmodules_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
