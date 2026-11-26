# openapi_required_check

依 approach-direction 契約處理 openapi.yaml 並交付 opena…

## What it does

The agent needs workflow openapi_required_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/openapi_required_check/workflow.zip` and verify `sha256` matches the catalog (`45e113b143a7039119e6e4df24f151ca66da7eb50e4648d6bd7ca88ae0d971fa`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/openapi_required_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
