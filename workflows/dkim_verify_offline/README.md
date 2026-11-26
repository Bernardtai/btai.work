# dkim_verify_offline

依 approach-direction 契約處理 input.json 並交付 dkim_re…

## What it does

The agent needs workflow dkim_verify_offline.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dkim_verify_offline/workflow.zip` and verify `sha256` matches the catalog (`e971052d880baf32fe1a659c99ba8326762dbfcae994fa980e47c89422a67ecb`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dkim_verify_offline/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
