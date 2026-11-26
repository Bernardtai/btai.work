# changelog_keep

由 versions JSON 組 Keep a Changelog Markdown

## What it does

The agent wrote versions and bullets JSON and needs Keep a Changelog Markdown.

## What it does not do

不讀 git

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `md` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/changelog_keep/workflow.zip` and verify `sha256` matches the catalog (`ebfa8c3c44e2d3da64572eafdf30180bc700df2f9039caebb5f4863928ed3b83`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/changelog_keep/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
