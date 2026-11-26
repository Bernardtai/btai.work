# commonmark_thematic_break_check

讀取 doc.md，依 commonmark/commonmark-spec 慣例產出 them…

## What it does

讀取 doc.md，依 commonmark/commonmark-spec 慣例產出 thematic_break_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/commonmark_thematic_break_check/workflow.zip` and verify `sha256` matches the catalog (`c2328252b5420ea30551d83ea255b81498b56577ef9d6724dc141963297cd438`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/commonmark_thematic_break_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
