# commonmark_link_reference_inventory

讀取 doc.md，依 commonmark/commonmark-spec 慣例產出 link…

## What it does

讀取 doc.md，依 commonmark/commonmark-spec 慣例產出 link_ref_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/commonmark_link_reference_inventory/workflow.zip` and verify `sha256` matches the catalog (`e6fb90a85ec0aa9f9060bc9a893b92483f84d5c2aef82f42dd6d7ef3acd2123e`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/commonmark_link_reference_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
