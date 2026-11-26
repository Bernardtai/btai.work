# shipment_open_qty

依 approach-direction 契約處理 input.json 並交付 shipmen…

## What it does

The agent needs workflow shipment_open_qty.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/shipment_open_qty/workflow.zip` and verify `sha256` matches the catalog (`86ef2c38f8bc9848df8f731d3b15838f87d9af7a965fec1b75f3ae24d7a9930d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/shipment_open_qty/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
