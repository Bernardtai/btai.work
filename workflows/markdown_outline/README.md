# markdown_outline

從單一 Markdown 產生 TOC JSON 與 anchor，不改正文

## What it does

The agent has one Markdown file and needs a TOC with documented anchor algorithm.

## What it does not do

不改寫文章 不翻譯

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/markdown_outline/workflow.zip` and verify `sha256` matches the catalog (`d518fce4a9b316e3a03966b5feccd2e53dffe663eac7d8f833dd051bbf27cc47`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/markdown_outline/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
