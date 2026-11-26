# ninja_commands_inventory

依 approach-direction 契約處理 build.ninja 並交付 ninja_…

## What it does

The agent needs workflow ninja_commands_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ninja_commands_inventory/workflow.zip` and verify `sha256` matches the catalog (`69f8c1945c08106c44ef67ec19155af275a1de22395f12ecc0939505659fa9b2`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ninja_commands_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
