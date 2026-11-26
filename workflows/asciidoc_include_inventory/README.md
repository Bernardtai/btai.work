# asciidoc_include_inventory

讀取 doc.adoc，依 asciidoctor/asciidoctor 慣例產出 adoc_…

## What it does

讀取 doc.adoc，依 asciidoctor/asciidoctor 慣例產出 adoc_includes.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/asciidoc_include_inventory/workflow.zip` and verify `sha256` matches the catalog (`36ce067c06d9bc7e93ae070bf1e9be2d1f47fd5c64b8a1053cdeabee241a61dd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/asciidoc_include_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
