# pymdown_details_block_harvest

讀取 doc.md，依 facelessuser/pymdown-extensions 慣例產出…

## What it does

讀取 doc.md，依 facelessuser/pymdown-extensions 慣例產出 details_blocks.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pymdown_details_block_harvest/workflow.zip` and verify `sha256` matches the catalog (`7107dc75c3f2e2da9b12a76de7005aab7af8c7595863a02088a6533354566cc7`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pymdown_details_block_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
