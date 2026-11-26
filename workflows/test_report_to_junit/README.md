# test_report_to_junit

依 approach-direction 契約處理 tests.tap 並交付 junit.xm…

## What it does

The agent needs workflow test_report_to_junit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `xml` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/test_report_to_junit/workflow.zip` and verify `sha256` matches the catalog (`760add168fb6892497b3fed0ad71b6ab6b19a3b5d952fb752a62876c8635e0f0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/test_report_to_junit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
