# procfile_inventory

盤點 Procfile 程序類型與指令原文

## What it does

The agent has a Procfile and needs process name inventory JSON.

## What it does not do

不啟動程序。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/procfile_inventory/workflow.zip` and verify `sha256` matches the catalog (`eda2adca4a3fe0561a2cfd3c1bf6302a994dd5f0407b3c46a60619481385deb9`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/procfile_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
