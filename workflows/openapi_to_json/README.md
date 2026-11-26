# openapi_to_json

依 approach-direction 契約處理 openapi.yaml 並交付 opena…

## What it does

The agent needs workflow openapi_to_json.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/openapi_to_json/workflow.zip` and verify `sha256` matches the catalog (`b3a92767e192e0fecb0a90c4de0f9e498289ca5f292f7aeedfbe2772c6e377be`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/openapi_to_json/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
