# unit_convert

固定單位表數值換算

## What it does

The agent has value, from, to for a fixed unit table without currencies.

## What it does not do

不含貨幣

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/unit_convert/workflow.zip` and verify `sha256` matches the catalog (`696abc1a2152905b3bf7eddc1ba506012864a312177e313cdcffbf587676cb31`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/unit_convert/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
