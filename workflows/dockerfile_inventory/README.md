# dockerfile_inventory

依 approach-direction 契約處理 Dockerfile 並交付 dockerf…

## What it does

The agent needs workflow dockerfile_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dockerfile_inventory/workflow.zip` and verify `sha256` matches the catalog (`e90b7a446bda0866a9d5fcda9f9b7ad7cc2b4fd3aab01504b6a04593b9bec56f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dockerfile_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
