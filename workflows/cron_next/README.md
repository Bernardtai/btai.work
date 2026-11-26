# cron_next

計算 cron 下次 N 個 UTC 時刻

## What it does

The agent has one cron expression and needs next N UTC times.

## What it does not do

不安裝 cron

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/cron_next/workflow.zip` and verify `sha256` matches the catalog (`9976386ea5f7fb8b364cea9ffd5744452ad0d9ec4897ad32341d1aa1b398fe36`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/cron_next/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
