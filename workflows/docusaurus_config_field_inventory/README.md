# docusaurus_config_field_inventory

讀取 docusaurus.config.js，參數 field 指定輸出（edit_url、p…

## What it does

讀取 docusaurus.config.js，參數 field 指定輸出（edit_url、prism_languages 等），寫入 docusaurus_config_field.json。

## What it does not do

不跑 docusaurus build 不執行 JS。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/docusaurus_config_field_inventory/workflow.zip` and verify `sha256` matches the catalog (`462691fb84780e4efac703573215afd3eb807d72190050b7010994a7cdae0037`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/docusaurus_config_field_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
