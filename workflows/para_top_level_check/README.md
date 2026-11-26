# para_top_level_check

讀 `paths.json`，驗證第一層目錄是否屬於參數 `roots`（預設 PARA 四類）…

## What it does

讀 `paths.json`，驗證第一層目錄是否屬於參數 `roots`（預設 PARA 四類）；子路徑僅報告不評分。

## What it does not do

不決定文件屬哪一類 不建議專案結束與否。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/para_top_level_check/workflow.zip` and verify `sha256` matches the catalog (`d3b40fbe5d5be1e8558a8d73b095d91d06060cd4138a3fe840799539392b86ea`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/para_top_level_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
