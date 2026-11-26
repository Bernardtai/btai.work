# taskfile_inventory

依 approach-direction 契約處理 Taskfile.yml 並交付 taskf…

## What it does

The agent needs workflow taskfile_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/taskfile_inventory/workflow.zip` and verify `sha256` matches the catalog (`92f232491faef1cf4d84758d52bdf40d4ad00f91153152345fade3727f491f46`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/taskfile_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
