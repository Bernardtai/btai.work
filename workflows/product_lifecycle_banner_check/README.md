# product_lifecycle_banner_check

讀取 doc.md，依 cloudflare/cloudflare-docs 慣例產出 life…

## What it does

讀取 doc.md，依 cloudflare/cloudflare-docs 慣例產出 lifecycle_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/product_lifecycle_banner_check/workflow.zip` and verify `sha256` matches the catalog (`6026313e3cd84cbf95dd956fe8e3d7fb4a6174823b019d83026baa602a46331b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/product_lifecycle_banner_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
