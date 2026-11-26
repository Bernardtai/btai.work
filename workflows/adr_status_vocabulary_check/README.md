# adr_status_vocabulary_check

讀取 adr.md，依 npryce/adr-tools 慣例產出 adr_status_rep…

## What it does

讀取 adr.md，依 npryce/adr-tools 慣例產出 adr_status_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/adr_status_vocabulary_check/workflow.zip` and verify `sha256` matches the catalog (`f3048e081ac3d4a4a12ab1f2d778c3f6c7817b2357dc0aa79064ac598a36e24e`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/adr_status_vocabulary_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
