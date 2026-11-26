# devcontainer_inventory

依 approach-direction 契約處理 devcontainer.json 並交付 …

## What it does

The agent needs workflow devcontainer_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/devcontainer_inventory/workflow.zip` and verify `sha256` matches the catalog (`a36e2338971af50f289454d90b1970ddfc1d0982e90d304926d5faebf2dd08ab`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/devcontainer_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
