# env_example_inventory

盤點 .env.example 鍵名與占位

## What it does

The agent has env example file and needs key inventory JSON.

## What it does not do

不讀 .env 機密值 不連雲端驗證。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/env_example_inventory/workflow.zip` and verify `sha256` matches the catalog (`26edc99cfc5830ed06a1087d2c8a7d6aaddc7db4de0ecfbc1373321aa8c738c5`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/env_example_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
