# epub_opf_emit

依 approach-direction 契約處理 opf.json 並交付 content.o…

## What it does

The agent needs workflow epub_opf_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `xml` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/epub_opf_emit/workflow.zip` and verify `sha256` matches the catalog (`02877e4446ec848a9198a3a592862834f3f09fb80bfe013ebc30712815d5391f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/epub_opf_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
