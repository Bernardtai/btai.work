# po_receipt_balance

依 approach-direction 契約處理 input.json 並交付 po_rece…

## What it does

The agent needs workflow po_receipt_balance.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/po_receipt_balance/workflow.zip` and verify `sha256` matches the catalog (`99cd8ae95c7d95312f3ed82e62fb4fb2c5dc9954c01e08596a3a023243bcfd67`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/po_receipt_balance/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
