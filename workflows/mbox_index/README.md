# mbox_index

mbox 索引標頭

## What it does

The agent has one mbox and needs from, date, subject index.

## What it does not do

不摘要正文

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mbox_index/workflow.zip` and verify `sha256` matches the catalog (`87d6f0f2203b3ce3ab93272f2af51f108936b9d7d2d3937ccc7dcc77a389a2a6`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mbox_index/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
