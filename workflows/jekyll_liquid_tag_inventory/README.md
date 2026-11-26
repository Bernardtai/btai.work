# jekyll_liquid_tag_inventory

讀取 doc.md，依 jekyll/jekyll 慣例產出 liquid_tags.json

## What it does

讀取 doc.md，依 jekyll/jekyll 慣例產出 liquid_tags.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jekyll_liquid_tag_inventory/workflow.zip` and verify `sha256` matches the catalog (`c3ba730260250ed1cc71f31da363f2616e969c8f623997f7d3c5ea5cf8402f06`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jekyll_liquid_tag_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
