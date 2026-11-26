# stock_fifo_consume

依 approach-direction 契約處理 input.json 並交付 fifo_re…

## What it does

The agent needs workflow stock_fifo_consume.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/stock_fifo_consume/workflow.zip` and verify `sha256` matches the catalog (`2491507919ea1bb136e3af96773f0c332114804d7e9220492a8558fd1cc5ef42`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/stock_fifo_consume/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
