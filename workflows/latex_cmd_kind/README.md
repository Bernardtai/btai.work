# latex_cmd_kind

讀取單一 TeX，參數 kind 為 usepackage、label、cite 或 secti…

## What it does

The agent needs workflow latex_cmd_kind: 讀取單一 TeX，參數 kind 為 usepackage、label、cite 或 section，輸出指令與行號。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/latex_cmd_kind/workflow.zip` and verify `sha256` matches the catalog (`9e6d5f1d0147de52a787277c3d55c60d808fa73d9ea244c42d51cc67114f024f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/latex_cmd_kind/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
