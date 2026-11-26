# ohlcv_csv_normalize

OHLCV CSV normalize

## What it does

The agent has messy OHLCV CSV exports and needs UTC-normalized candles plus gap/reject reports.

## What it does not do

抓取交易所或行情 API 補價格或補 bar 計算報酬或績效 執行交易策略或回測

## Input and output

- **Input:** `{"format": "tabular-csv/1", "profile": "path"}`
- **Output:** `csv` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ohlcv_csv_normalize/workflow.zip` and verify `sha256` matches the catalog (`d1676edd47cc43aea0509dca35a1fbb890e372631be1938e415414d5294979d8`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ohlcv_csv_normalize/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
