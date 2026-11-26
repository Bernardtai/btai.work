# ipynb_to_markdown

Notebook 轉 Markdown（用已存輸出）

## What it does

The agent has one notebook and needs Markdown using stored outputs only.

## What it does not do

不執行

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `md` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ipynb_to_markdown/workflow.zip` and verify `sha256` matches the catalog (`328292b1cb5c7cccd51881af0d4303ba39b2ca05d52284180fb3df276f076e9d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ipynb_to_markdown/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
