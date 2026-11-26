# refund_remainder

依 approach-direction 契約處理 input.json 並交付 refund_…

## What it does

The agent needs workflow refund_remainder.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/refund_remainder/workflow.zip` and verify `sha256` matches the catalog (`25073345ef1986b14ed37276e627eb66eca6f93bd6761be5595e877c03edfe54`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/refund_remainder/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
