# chart_yaml_inventory

依 approach-direction 契約處理 Chart.yaml 並交付 chart_y…

## What it does

The agent needs workflow chart_yaml_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/chart_yaml_inventory/workflow.zip` and verify `sha256` matches the catalog (`9a3421ab72c8ec31d682972ee93130a205e1d9d7d789846fa0320de90b251f96`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/chart_yaml_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
