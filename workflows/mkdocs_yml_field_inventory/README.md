# mkdocs_yml_field_inventory

讀取 mkdocs.yml，參數 field 指定輸出鍵（如 plugins、site_name…

## What it does

讀取 mkdocs.yml，參數 field 指定輸出鍵（如 plugins、site_name、material_features），寫入 mkdocs_yml_field.json。

## What it does not do

不跑 mkdocs build 不修改 yml。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mkdocs_yml_field_inventory/workflow.zip` and verify `sha256` matches the catalog (`61b998a307d485c883fdb67398cc8a55f6cd4f723a40c25d0cf7af917ad8ae18`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mkdocs_yml_field_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
