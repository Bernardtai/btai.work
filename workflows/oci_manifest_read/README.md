# oci_manifest_read

依 approach-direction 契約處理 manifest.json 並交付 oci_…

## What it does

The agent needs workflow oci_manifest_read.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/oci_manifest_read/workflow.zip` and verify `sha256` matches the catalog (`08196eea9bbc713454a71f1afeed7885666f9d4d133f234fd9c1f3e31d10b3fa`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/oci_manifest_read/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
