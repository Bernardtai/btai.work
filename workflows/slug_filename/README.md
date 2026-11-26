# slug_filename

標題 JSON 產檔名 slug

## What it does

The agent has a title string JSON and needs one filename slug.

## What it does not do

不改 repo

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/slug_filename/workflow.zip` and verify `sha256` matches the catalog (`94b2651a8d6ad5a3034413a433e17c8317bd62493e0517fc70a38da13b1e0368`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/slug_filename/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
