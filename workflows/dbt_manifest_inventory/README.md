# dbt_manifest_inventory

依 approach-direction 契約處理 manifest.json 並交付 dbt_…

## What it does

The agent needs workflow dbt_manifest_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dbt_manifest_inventory/workflow.zip` and verify `sha256` matches the catalog (`8e049ce2152faa86e43a121761a1104768531181e8e820ccafb56abcaa1cfad4`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dbt_manifest_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
