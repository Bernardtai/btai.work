# epub_pack_view

讀取單一 EPUB，參數 view 為 metadata、manifest 或 spine，輸出…

## What it does

The agent needs workflow epub_pack_view: 讀取單一 EPUB，參數 view 為 metadata、manifest 或 spine，輸出該段 JSON。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/epub_pack_view/workflow.zip` and verify `sha256` matches the catalog (`9bcd8f2963a4d4048ca226e85a48647b1d3bcc5205062fdc905cdbc3b5b0f304`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/epub_pack_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
