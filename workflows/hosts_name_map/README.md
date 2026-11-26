# hosts_name_map

Build the name map for one hosts file by address family and write JSON

## What it does

The agent needs workflow hosts_name_map: Build the name map for one hosts file by address family and write JSON.

## What it does not do

multiple files network access an agent rewriting the workflow

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/hosts_name_map/workflow.zip` and verify `sha256` matches the catalog (`81f51da0fa2bbd6815443a06a49831424cb2aad52975e9253ea4fc1df673a916`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/hosts_name_map/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
