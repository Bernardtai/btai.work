# ninja_targets_inventory

依 approach-direction 契約處理 build.ninja 並交付 ninja_…

## What it does

The agent needs workflow ninja_targets_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ninja_targets_inventory/workflow.zip` and verify `sha256` matches the catalog (`e2d4a857cb8cc75f56b91a224c335e2cf98c6b48106317dfb1c1ef0396f28155`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ninja_targets_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
