# backtest_assumption_sheet

回測假設必填檢查表

## What it does

The agent needs to validate backtest cost and execution assumptions before any simulation.

## What it does not do

執行回測 計算績效或夏普 修改價格或 K 線資料 抓取交易所費率 API

## Input and output

- **Input:** `{"format": "json/1", "profile": "path"}`
- **Output:** `html` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/backtest_assumption_sheet/workflow.zip` and verify `sha256` matches the catalog (`f2e293f57dcdf99608765294858d662d02c0b7a934d1e9589db6352b622f86ab`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/backtest_assumption_sheet/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
