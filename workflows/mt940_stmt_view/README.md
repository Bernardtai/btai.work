# mt940_stmt_view

讀取單一 MT940，參數 view 為 balances 或 entries，輸出餘額或逐筆記…

## What it does

The agent needs workflow mt940_stmt_view: 讀取單一 MT940，參數 view 為 balances 或 entries，輸出餘額或逐筆記帳的 JSON，不連線銀行。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mt940_stmt_view/workflow.zip` and verify `sha256` matches the catalog (`9d12ba60e4c86424667d27e290acd0b4d9e7418ecf3d3f03726dbfd2b8012786`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mt940_stmt_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
