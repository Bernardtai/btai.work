# oembed_discovery_check

依 approach-direction 契約處理 page.html 並交付 oembed_l…

## What it does

The agent needs workflow oembed_discovery_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/oembed_discovery_check/workflow.zip` and verify `sha256` matches the catalog (`1bc5033ece0b0f7f7a6176663c5355bc3c7ad6ea1afc41c3e7726d7ee5316bd8`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/oembed_discovery_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
