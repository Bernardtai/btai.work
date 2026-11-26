# quarto_yaml_frontmatter_inventory

讀取 doc.qmd，依 quarto-dev/quarto-cli 慣例產出 quarto_m…

## What it does

讀取 doc.qmd，依 quarto-dev/quarto-cli 慣例產出 quarto_meta.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/quarto_yaml_frontmatter_inventory/workflow.zip` and verify `sha256` matches the catalog (`bfb44df9f7c940b6f7b065bb098b46b1cb7c1f681ade9d7359e158698830d8fc`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/quarto_yaml_frontmatter_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
