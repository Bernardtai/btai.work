# sarif_normalize

依 approach-direction 契約處理 results.sarif 並交付 sari…

## What it does

The agent needs workflow sarif_normalize.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sarif_normalize/workflow.zip` and verify `sha256` matches the catalog (`97ce9f1a061ed133467458dc578ca799092b873cccbfa91999a16f2d9b81b522`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sarif_normalize/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
