# editorconfig_inventory

盤點 .editorconfig 區段與鍵值

## What it does

The agent has .editorconfig and needs section inventory JSON.

## What it does not do

不對工作樹套用規則。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/editorconfig_inventory/workflow.zip` and verify `sha256` matches the catalog (`3e2d944bbb350c8c33fd9482a5853172d07dfcb1d07f81d2985f2c7152b75572`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/editorconfig_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
