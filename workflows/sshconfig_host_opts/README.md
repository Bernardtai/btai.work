# sshconfig_host_opts

讀取單一 OpenSSH 設定，參數 host 為 Host 樣式或星號，輸出相符區塊的選項

## What it does

The agent needs workflow sshconfig_host_opts: 讀取單一 OpenSSH 設定，參數 host 為 Host 樣式或星號，輸出相符區塊的選項。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sshconfig_host_opts/workflow.zip` and verify `sha256` matches the catalog (`f00265fb26fb0ae227328a695f80160d81960028957fef352a9cdd2ea851a0eb`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sshconfig_host_opts/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
