# ci_pipeline_inventory

依 approach-direction 契約處理 workflow.yml 並交付 ci_pi…

## What it does

The agent needs workflow ci_pipeline_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ci_pipeline_inventory/workflow.zip` and verify `sha256` matches the catalog (`eb4cbbc64997fb8eba095855a6cd3ea34dad4d031de366289fceb83b34f2b1d0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ci_pipeline_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
