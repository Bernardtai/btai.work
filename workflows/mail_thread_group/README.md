# mail_thread_group

依 approach-direction 契約處理 headers.jsonl 並交付 thre…

## What it does

The agent needs workflow mail_thread_group.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mail_thread_group/workflow.zip` and verify `sha256` matches the catalog (`75f31164f6ca99d37da8d44b0bba44970378cf2b05b90eafaa95a7c40146e93a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mail_thread_group/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
