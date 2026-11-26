# mdbook_toml_field_inventory

讀取 book.toml，參數 field 指定輸出（full、title_remove、red…

## What it does

讀取 book.toml，參數 field 指定輸出（full、title_remove、redirect 等），寫入 mdbook_toml_field.json。

## What it does not do

不執行 mdbook build。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mdbook_toml_field_inventory/workflow.zip` and verify `sha256` matches the catalog (`08456f1bd4d254c23fb0b4406ab8c3d6f0ead6152b799d40c8a4ea4f8640c675`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mdbook_toml_field_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
