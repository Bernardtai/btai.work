# dataview_inline_field_harvest

讀取 file_list.json，依 blacksmithgu/obsidian-datavi…

## What it does

讀取 file_list.json，依 blacksmithgu/obsidian-dataview 慣例產出 inline_fields.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dataview_inline_field_harvest/workflow.zip` and verify `sha256` matches the catalog (`ffb43e48920bd9866cf0b3550395be215b4d83114802850c1500dcd1bda8ba49`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dataview_inline_field_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
