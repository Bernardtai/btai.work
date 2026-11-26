# desktop_entry_group

讀取單一 desktop 檔，參數 group 為 entry 或 action，輸出該群組鍵值

## What it does

The agent needs workflow desktop_entry_group: 讀取單一 desktop 檔，參數 group 為 entry 或 action，輸出該群組鍵值。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/desktop_entry_group/workflow.zip` and verify `sha256` matches the catalog (`f256f818e819b7724b612caedb615ee4e95b21e8b54097319d52aab67e55708b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/desktop_entry_group/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
