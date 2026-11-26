# open_graph_tags_check

檢查單頁 HTML 的 Open Graph 必填標籤

## What it does

The agent has one HTML page and needs Open Graph required tag report.

## What it does not do

不抓 og:image 不改 HTML 不用 Twitter 標籤補缺。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/open_graph_tags_check/workflow.zip` and verify `sha256` matches the catalog (`a5a5026f2214e8de90fe94239f3345f7bc51f2e3890cd8c6d561acb685f92f54`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/open_graph_tags_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
