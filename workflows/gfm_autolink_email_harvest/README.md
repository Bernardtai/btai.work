# gfm_autolink_email_harvest

讀取 doc.md，依 GFM spec 慣例產出 autolink_emails.json

## What it does

讀取 doc.md，依 GFM spec 慣例產出 autolink_emails.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gfm_autolink_email_harvest/workflow.zip` and verify `sha256` matches the catalog (`c7cf5b22b70b2dffb220afd19deb9cfb9fa2ad06632d9411ec29c6ddd23ad536`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gfm_autolink_email_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
