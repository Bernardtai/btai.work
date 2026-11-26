# markdown_table

轉換 Markdown 內單表或 CSV 與 markdown 間格式

## What it does

The agent has one markdown table or CSV and needs to=csv|markdown for that table only.

## What it does not do

不剖析欄位統計

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `csv` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/markdown_table/workflow.zip` and verify `sha256` matches the catalog (`2c4a0aa88783d7ab5b817b3d382c4cb1a5e09655f188f07bc44fdce79db9dc8e`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/markdown_table/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
