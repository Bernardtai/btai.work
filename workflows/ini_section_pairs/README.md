# ini_section_pairs

讀取單一 INI，參數 section 為區段名稱或星號，輸出該區鍵值對

## What it does

The agent needs workflow ini_section_pairs: 讀取單一 INI，參數 section 為區段名稱或星號，輸出該區鍵值對。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ini_section_pairs/workflow.zip` and verify `sha256` matches the catalog (`6c64f04f460199d7c2c130aa93c952999f5c77e6b69b4a16002774e1b685b542`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ini_section_pairs/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
