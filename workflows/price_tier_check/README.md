# price_tier_check

比對訂單列單價是否符合數量帶價格表

## What it does

The agent has tier prices and line items and needs mismatch report JSON.

## What it does not do

不改價 不換算幣別 不算總額。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/price_tier_check/workflow.zip` and verify `sha256` matches the catalog (`bad437cdc43b36924994778f417f23858f3675a5a880ee46f612b64ae30bd37a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/price_tier_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
