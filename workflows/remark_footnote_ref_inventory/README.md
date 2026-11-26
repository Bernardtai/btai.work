# remark_footnote_ref_inventory

讀取 doc.md，依 remarkjs/remark 慣例產出 footnote_report…

## What it does

讀取 doc.md，依 remarkjs/remark 慣例產出 footnote_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/remark_footnote_ref_inventory/workflow.zip` and verify `sha256` matches the catalog (`acbf5cdd7e5afbfc527e1bca8ba34f2c660c6743640dd3e1835aa4b4b0799233`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/remark_footnote_ref_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
