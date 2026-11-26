# webfinger_emit

依 approach-direction 契約處理 webfinger_src.json 並交付…

## What it does

The agent needs workflow webfinger_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/webfinger_emit/workflow.zip` and verify `sha256` matches the catalog (`55f9b600a50a486c262b4c749cbd9c466067a818afc2ad0fc75fd2494e116c37`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/webfinger_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
