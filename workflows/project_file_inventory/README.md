# project_file_inventory

依 approach-direction 契約處理 input.json 並交付 project…

## What it does

The agent needs workflow project_file_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/project_file_inventory/workflow.zip` and verify `sha256` matches the catalog (`e8e6a0b3e6728ce39d8c83434e46b1362b9ceab5c4fb3dde3bdaf62a20f05178`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/project_file_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
