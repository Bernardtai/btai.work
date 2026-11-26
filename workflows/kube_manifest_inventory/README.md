# kube_manifest_inventory

依 approach-direction 契約處理 manifest.yaml 並交付 kube…

## What it does

The agent needs workflow kube_manifest_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/kube_manifest_inventory/workflow.zip` and verify `sha256` matches the catalog (`c6115f6dacd64286c913d689891ca1de36a3f75e2de2ede36b7ffa4d0b49dcac`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/kube_manifest_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
