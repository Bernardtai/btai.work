# docsify_coverpage_frontmatter_check

讀取 _coverpage.md，依 docsifyjs/docsify 慣例產出 coverp…

## What it does

讀取 _coverpage.md，依 docsifyjs/docsify 慣例產出 coverpage_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/docsify_coverpage_frontmatter_check/workflow.zip` and verify `sha256` matches the catalog (`7b42be4d6aa6e0dd9d80f67f5e37593880be822a93c737f94cef65ac0fac4bfd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/docsify_coverpage_frontmatter_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
