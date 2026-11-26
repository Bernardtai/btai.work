# adr_log_record_parse

讀取 adr-log.md，依 npryce/adr-tools 慣例產出 adr_log.js…

## What it does

讀取 adr-log.md，依 npryce/adr-tools 慣例產出 adr_log.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/adr_log_record_parse/workflow.zip` and verify `sha256` matches the catalog (`8d23d8ad1129f7dc77a9d45be62dad6dbea9b0b9a49387a5b62f390c22495e15`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/adr_log_record_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
