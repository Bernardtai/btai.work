# doccode_review_checklist_harvest

讀取 checklist.md，依 writethedocs 慣例產出 checklist_it…

## What it does

讀取 checklist.md，依 writethedocs 慣例產出 checklist_items.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/doccode_review_checklist_harvest/workflow.zip` and verify `sha256` matches the catalog (`3a8ad56926b0c55c36c164dae1aac049e2d7ac8c69410ffcd12eb682245fdc2a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/doccode_review_checklist_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
