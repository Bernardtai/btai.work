# helm_values_inventory

依 approach-direction 契約處理 values.yaml 並交付 helm_v…

## What it does

The agent needs workflow helm_values_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/helm_values_inventory/workflow.zip` and verify `sha256` matches the catalog (`83258fecc36650c47955a1d7fb0ef1006f2a29f4b65ac9fd44dfe19723d8aa25`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/helm_values_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
