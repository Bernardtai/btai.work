# curl_parse

解析 curl 指令 JSON

## What it does

The agent has one curl command text and needs method, URL, headers JSON.

## What it does not do

不發請求

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/curl_parse/workflow.zip` and verify `sha256` matches the catalog (`d7cb24b9843e97d76d7e52c2384bb9d738ffc1db598193d8665d40e7c980cdbf`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/curl_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
