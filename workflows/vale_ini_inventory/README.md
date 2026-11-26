# vale_ini_inventory

解析 `.vale.ini` 的 `StylesPath`、`Packages`、`[*.md]…

## What it does

解析 `.vale.ini` 的 `StylesPath`、`Packages`、`[*.md] BasedOnStyles` 等為結構化 JSON（不執行 Vale、不讀 `styles/` 內容）。

## What it does not do

不跑 prose lint 不改 `.vale.ini`。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/vale_ini_inventory/workflow.zip` and verify `sha256` matches the catalog (`5f4db1e089e8ce652ba50b1af08bf9332497230bae13b97ecf336ae1bde84700`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/vale_ini_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
