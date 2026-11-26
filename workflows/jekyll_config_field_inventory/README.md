# jekyll_config_field_inventory

讀取 _config.yml，參數 field 指定輸出鍵，寫入 jekyll_config_f…

## What it does

讀取 _config.yml，參數 field 指定輸出鍵，寫入 jekyll_config_field.json。

## What it does not do

不跑 jekyll build。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jekyll_config_field_inventory/workflow.zip` and verify `sha256` matches the catalog (`7010eafea241b77028a5ce281fe4fe73ab6950e8c2129dc42f3217fd06278851`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jekyll_config_field_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
