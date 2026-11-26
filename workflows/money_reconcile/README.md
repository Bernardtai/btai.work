# money_reconcile

核對列項、稅率與聲明總額的 minor 差額

## What it does

The agent has line items JSON, tax rate, and stated total in minor units.

## What it does not do

不記帳不報稅

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/money_reconcile/workflow.zip` and verify `sha256` matches the catalog (`45a2884cbfb8105da974533f18a8391179b9c0fc9e8a03e31760c9efa4a7ea15`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/money_reconcile/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
