# receipt_category_sum

依 approach-direction 契約處理 input.json 並交付 receipt…

## What it does

The agent needs workflow receipt_category_sum.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/receipt_category_sum/workflow.zip` and verify `sha256` matches the catalog (`f9b7339cbaa7fcf3fcc0ac4f362fd038010aa648e85da05df05afde244a3ea2f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/receipt_category_sum/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
