# rfc_section_anchor_inventory

讀取 rfc.md，依 rust-lang/rfcs 慣例產出 rfc_anchors.json

## What it does

讀取 rfc.md，依 rust-lang/rfcs 慣例產出 rfc_anchors.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/rfc_section_anchor_inventory/workflow.zip` and verify `sha256` matches the catalog (`4291685fdf15edd3b8dbefa04233d2ca514373d2367ab418c34296247f843d4c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/rfc_section_anchor_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
