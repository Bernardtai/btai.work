# font_name_slot

讀取單一字型檔，參數 name_id 為 1、2、4 或 6，輸出該名稱紀錄的字串

## What it does

The agent needs workflow font_name_slot: 讀取單一字型檔，參數 name_id 為 1、2、4 或 6，輸出該名稱紀錄的字串。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/font_name_slot/workflow.zip` and verify `sha256` matches the catalog (`d65b8b7a795bc6fcd2d0d39338e53b6303205912052760429dcfa857b962c00a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/font_name_slot/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
