# telegram_entity_pack

依 approach-direction 契約處理 draft.json 並交付 send_bo…

## What it does

The agent needs workflow telegram_entity_pack.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/telegram_entity_pack/workflow.zip` and verify `sha256` matches the catalog (`9bee42ceaf88ad4b05f5c33a655dbe0db06fcc220db5f9886fa54fff1bffe817`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/telegram_entity_pack/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
