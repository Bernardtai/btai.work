# dataview_task_link_check

讀取 doc.md，依 blacksmithgu/obsidian-dataview 慣例產出 …

## What it does

讀取 doc.md，依 blacksmithgu/obsidian-dataview 慣例產出 dataview_task_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dataview_task_link_check/workflow.zip` and verify `sha256` matches the catalog (`da5f8dd956a06d88b9497b5d45dc02fbf829f72753642c1a07b5eed31c85f32f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dataview_task_link_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
