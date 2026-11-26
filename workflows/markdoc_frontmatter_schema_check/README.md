# markdoc_frontmatter_schema_check

讀取 doc.md，依 markdoc/markdoc 慣例產出 markdoc_schema_…

## What it does

讀取 doc.md，依 markdoc/markdoc 慣例產出 markdoc_schema_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/markdoc_frontmatter_schema_check/workflow.zip` and verify `sha256` matches the catalog (`288252cdd236ac5fd9219b80b3556fbe5e1a8219768a69ac2c9e406ed71e5c65`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/markdoc_frontmatter_schema_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
