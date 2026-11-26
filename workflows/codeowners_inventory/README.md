# codeowners_inventory

依 approach-direction 契約處理 CODEOWNERS 並交付 codeown…

## What it does

The agent needs workflow codeowners_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/codeowners_inventory/workflow.zip` and verify `sha256` matches the catalog (`9366be595cbd4a29c417d26b124a783cd76b37ff79ed761e443b6681722419df`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/codeowners_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
