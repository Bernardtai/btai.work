# archive_list

讀取單一 zip 或 tar，列出成員路徑與大小為 JSON，不解壓

## What it does

The agent has one zip or tar archive and needs a JSON listing of member paths and sizes without extracting.

## What it does not do

不解壓 不解析成員內文 不掃目錄批次

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/archive_list/workflow.zip` and verify `sha256` matches the catalog (`cbd0aa797d8817da544f1a3faf3bf55b09eda869383c4f4897496ccfdc91c34d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/archive_list/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
