# docusaurus_sidebars_inventory

讀取 sidebars.js，依 meta/docusaurus 慣例產出 docusaurus…

## What it does

讀取 sidebars.js，依 meta/docusaurus 慣例產出 docusaurus_sidebars.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/docusaurus_sidebars_inventory/workflow.zip` and verify `sha256` matches the catalog (`0a62ab67a279ae6f698880e3df862dabcf198be060b18195c08c4396d7e7fdae`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/docusaurus_sidebars_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
