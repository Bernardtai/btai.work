# html_to_markdown

HTML 轉 Markdown（標題、連結、表格）

## What it does

The agent has one HTML file and needs Markdown with headings, links, tables.

## What it does not do

不猜減版式

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `md` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/html_to_markdown/workflow.zip` and verify `sha256` matches the catalog (`ec699e3cda790b4af945cacb984479a0980ceeca193ce0a14191fd2dd8bcc686`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/html_to_markdown/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
