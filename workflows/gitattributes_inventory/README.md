# gitattributes_inventory

依 approach-direction 契約處理 .gitattributes 並交付 git…

## What it does

The agent needs workflow gitattributes_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gitattributes_inventory/workflow.zip` and verify `sha256` matches the catalog (`0a140a470f5d321a1c192cb03d1a36ea582db6e179bec191b19d4b3d68e2bc95`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gitattributes_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
