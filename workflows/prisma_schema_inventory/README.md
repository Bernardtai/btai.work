# prisma_schema_inventory

依 approach-direction 契約處理 schema.prisma 並交付 pris…

## What it does

The agent needs workflow prisma_schema_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/prisma_schema_inventory/workflow.zip` and verify `sha256` matches the catalog (`716934b05900217f111c25b3151897945568e2abc5f922320d4cb5b24224bde8`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/prisma_schema_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
