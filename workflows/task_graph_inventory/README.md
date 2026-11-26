# task_graph_inventory

依 approach-direction 契約處理 task_graph.json 並交付 ta…

## What it does

The agent needs workflow task_graph_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/task_graph_inventory/workflow.zip` and verify `sha256` matches the catalog (`0b5cc8c2e2f6be0de07074bb1b7d5b27ffc1966ea3337eb487f53a0ff6bdc757`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/task_graph_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
