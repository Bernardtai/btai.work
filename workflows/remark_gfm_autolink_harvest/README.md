# remark_gfm_autolink_harvest

讀取 doc.md，依 remarkjs/remark 慣例產出 autolinks.json

## What it does

讀取 doc.md，依 remarkjs/remark 慣例產出 autolinks.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/remark_gfm_autolink_harvest/workflow.zip` and verify `sha256` matches the catalog (`ba19ea9ca263255bf6f9c6760517b968275ca43657980b458c7354d3e001c010`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/remark_gfm_autolink_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
