# charge_split

依 approach-direction 契約處理 input.json 並交付 charge_…

## What it does

The agent needs workflow charge_split.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/charge_split/workflow.zip` and verify `sha256` matches the catalog (`f96cd319763b60d72d6dbbb7ce956d36c82823307aba45dddf44e2fd5e288aa4`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/charge_split/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
