# mdx_component_import_inventory

讀取 doc.mdx，依 cloudflare/cloudflare-docs 慣例產出 mdx…

## What it does

讀取 doc.mdx，依 cloudflare/cloudflare-docs 慣例產出 mdx_imports.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mdx_component_import_inventory/workflow.zip` and verify `sha256` matches the catalog (`8a722d20c7113fade7533d9ac861ea6aec55318089bd8c8302a0648f46ebe616`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mdx_component_import_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
