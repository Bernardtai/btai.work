# list_headers_parse

從單封 .eml 抽出 List-* 與退訂信頭

## What it does

The agent has one list email .eml and needs List-Unsubscribe metadata.

## What it does not do

不對退訂 URL 發請求 不寄信。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/list_headers_parse/workflow.zip` and verify `sha256` matches the catalog (`35e8bb184d081bd536ab98f2141d26b177aa074a94375473d0d956aa2bbf9afb`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/list_headers_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
