# docsify_sidebar_parse

讀取 _sidebar.md，依 docsifyjs/docsify 慣例產出 docsify_…

## What it does

讀取 _sidebar.md，依 docsifyjs/docsify 慣例產出 docsify_sidebar.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/docsify_sidebar_parse/workflow.zip` and verify `sha256` matches the catalog (`731fa25d18310c632ee6ec86daaa62a7a473c25aa7c6ae459d6780f049bb3492`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/docsify_sidebar_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
