# ofx_transactions

OFX 已入帳交易表格

## What it does

The agent has one OFX and needs posted transactions table only.

## What it does not do

不分類

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `csv` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ofx_transactions/workflow.zip` and verify `sha256` matches the catalog (`a4bb64f40a593a0d1812da3c71c5228abe9815f3b005cd71cdd0461be53710e7`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ofx_transactions/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
