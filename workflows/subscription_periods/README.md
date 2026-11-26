# subscription_periods

依 approach-direction 契約處理 input.json 並交付 subscri…

## What it does

The agent needs workflow subscription_periods.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/subscription_periods/workflow.zip` and verify `sha256` matches the catalog (`fed3220077ee369a785b69335f034facfb122dd1839ca7cdbba0070541674cf1`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/subscription_periods/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
