# nodeinfo_20_emit

依 approach-direction 契約處理 nodeinfo.json 並交付 node…

## What it does

The agent needs workflow nodeinfo_20_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/nodeinfo_20_emit/workflow.zip` and verify `sha256` matches the catalog (`833e0cd49dec75244d065684b0bbd7c394a92fab20885919b208313b24602838`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/nodeinfo_20_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
