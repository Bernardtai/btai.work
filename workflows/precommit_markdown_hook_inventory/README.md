# precommit_markdown_hook_inventory

讀取 .pre-commit-config.yaml，依 pre-commit/pre-comm…

## What it does

讀取 .pre-commit-config.yaml，依 pre-commit/pre-commit 慣例產出 md_hooks.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/precommit_markdown_hook_inventory/workflow.zip` and verify `sha256` matches the catalog (`6cec774772ef979bc31e6f43e58a4862bee41b4f6dc6a60b9da2677f0421cb98`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/precommit_markdown_hook_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
