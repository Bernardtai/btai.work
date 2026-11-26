# bsky_facet_pack

依 approach-direction 契約處理 post.json 並交付 facet_re…

## What it does

The agent needs workflow bsky_facet_pack.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/bsky_facet_pack/workflow.zip` and verify `sha256` matches the catalog (`f30eb563242b176d4cea78248aca6a9cff85c44edf14190bb7224cf5ce6f6f09`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/bsky_facet_pack/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
