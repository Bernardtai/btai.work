# pymdown_highlight_linenums_check

讀取 doc.md，依 facelessuser/pymdown-extensions 慣例產出…

## What it does

讀取 doc.md，依 facelessuser/pymdown-extensions 慣例產出 highlight_linenums_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pymdown_highlight_linenums_check/workflow.zip` and verify `sha256` matches the catalog (`8457caadb1ed7bea57c3f66fde0dd5630b6e12dadce6892f71c543f106ec1d30`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pymdown_highlight_linenums_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
