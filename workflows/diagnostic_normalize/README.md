# diagnostic_normalize

依 approach-direction 契約處理 input.json 並交付 diagnos…

## What it does

The agent needs workflow diagnostic_normalize.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/diagnostic_normalize/workflow.zip` and verify `sha256` matches the catalog (`6f616f2295c353ad3f561e4805ec7e915b1820dff7a80ac2941b16c126111a71`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/diagnostic_normalize/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
