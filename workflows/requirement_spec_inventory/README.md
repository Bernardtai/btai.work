# requirement_spec_inventory

依 approach-direction 契約處理 input.json 並交付 require…

## What it does

The agent needs workflow requirement_spec_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/requirement_spec_inventory/workflow.zip` and verify `sha256` matches the catalog (`b51b9aea9467b9d7fbef14adc89903fec29f1d4ccc3b0b61ef631cb7974b6fba`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/requirement_spec_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
