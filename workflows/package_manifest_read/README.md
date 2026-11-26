# package_manifest_read

依 approach-direction 契約處理 input.json 並交付 package…

## What it does

The agent needs workflow package_manifest_read.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/package_manifest_read/workflow.zip` and verify `sha256` matches the catalog (`2b63b71c1213673b305154184a503ed8aba962d7d5762c5bb74cae9235be8fbe`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/package_manifest_read/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
