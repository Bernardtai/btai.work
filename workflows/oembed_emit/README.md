# oembed_emit

依 approach-direction 契約處理 oembed_src.json 並交付 oe…

## What it does

The agent needs workflow oembed_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/oembed_emit/workflow.zip` and verify `sha256` matches the catalog (`ee768159b430f51f950d87cf95daa6391e6baca43ae4c67b71c5902c9d4e0f0d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/oembed_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
