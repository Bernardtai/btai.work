# mdbook_summary_parse

依 mdBook 語法解析前綴章、編號章、分隔線、草稿 `[Title]()`；輸出巢狀 `ch…

## What it does

依 mdBook 語法解析前綴章、編號章、分隔線、草稿 `[Title]()`；輸出巢狀 `chapters`。

## What it does not do

不執行 `mdbook build` 不抓網路。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mdbook_summary_parse/workflow.zip` and verify `sha256` matches the catalog (`40b2e7cdbe98d7191c0d6a44b4ade22cf076aa688b82a283a3876b58bf1113a3`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mdbook_summary_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
