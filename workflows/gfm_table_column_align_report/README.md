# gfm_table_column_align_report

讀取 doc.md，依 GFM spec 慣例產出 gfm_table_report.json

## What it does

讀取 doc.md，依 GFM spec 慣例產出 gfm_table_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gfm_table_column_align_report/workflow.zip` and verify `sha256` matches the catalog (`905652c1ebb935946e502e78600fb9636d084fb164bb5be98719187cc8c9eef0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gfm_table_column_align_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
