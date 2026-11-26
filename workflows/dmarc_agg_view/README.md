# dmarc_agg_view

讀取單一 DMARC 彙總 XML，參數 view 為 sources、dispositions…

## What it does

The agent needs workflow dmarc_agg_view: 讀取單一 DMARC 彙總 XML，參數 view 為 sources、dispositions 或 dkim，輸出該視圖計數。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dmarc_agg_view/workflow.zip` and verify `sha256` matches the catalog (`3fd2e9f39efba25139034c31399411957143346b5897c34eecdadfda8fda956b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dmarc_agg_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
