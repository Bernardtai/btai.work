# just_recipe_inventory

依 approach-direction 契約處理 justfile 並交付 just_reci…

## What it does

The agent needs workflow just_recipe_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/just_recipe_inventory/workflow.zip` and verify `sha256` matches the catalog (`b441178a28db9bc4d3a57a5881bf23ea61ad31a04ba3e4c12588d03d5cd7911f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/just_recipe_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
