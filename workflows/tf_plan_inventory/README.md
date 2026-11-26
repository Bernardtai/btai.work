# tf_plan_inventory

依 approach-direction 契約處理 tfplan.json 並交付 tf_pla…

## What it does

The agent needs workflow tf_plan_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/tf_plan_inventory/workflow.zip` and verify `sha256` matches the catalog (`f1c0d40a64d768ffbfcca6b5d92d711b475ef3f00cd7439d16fa72b6cf6f720c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/tf_plan_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
