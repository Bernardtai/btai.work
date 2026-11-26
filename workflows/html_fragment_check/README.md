# html_fragment_check

依 approach-direction 契約處理 page.html 並交付 fragment…

## What it does

The agent needs workflow html_fragment_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/html_fragment_check/workflow.zip` and verify `sha256` matches the catalog (`2831e642cc6e5f903678fb9707bfb848144d455a86af00cdb8a29af4beebfdbb`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/html_fragment_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
