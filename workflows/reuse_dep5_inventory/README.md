# reuse_dep5_inventory

讀取 .reuse/dep5，依 REUSE 慣例產出 dep5.json

## What it does

讀取 .reuse/dep5，依 REUSE 慣例產出 dep5.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/reuse_dep5_inventory/workflow.zip` and verify `sha256` matches the catalog (`3c3c87d34aaf261ee6709d2a58dd17089e4ea79f56fee2b0e19b027ee4c22f5b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/reuse_dep5_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
