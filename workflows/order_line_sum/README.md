# order_line_sum

彙總訂單明細列的金額與數量

## What it does

The agent has order lines JSON and needs per-order totals CSV.

## What it does not do

不算稅 不核對聲明總額 不算運費。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `csv` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/order_line_sum/workflow.zip` and verify `sha256` matches the catalog (`b17f373ef00c07bb6fec22091f7b8f2d61bb51e0db353e1412974844c1f1f5ad`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/order_line_sum/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
