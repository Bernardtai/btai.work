# tsconfig_inventory

依 approach-direction 契約處理 tsconfig.json 並交付 tsco…

## What it does

The agent needs workflow tsconfig_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/tsconfig_inventory/workflow.zip` and verify `sha256` matches the catalog (`e124fbe19ff0eaf2b14f1f09478f8e5626508f6ddc10eadaca553535925f4eff`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/tsconfig_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
