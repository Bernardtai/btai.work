# obsidian_properties_yaml_check

讀取 doc.md，依 obsidianmd/obsidian-skills 慣例產出 prop…

## What it does

讀取 doc.md，依 obsidianmd/obsidian-skills 慣例產出 properties_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/obsidian_properties_yaml_check/workflow.zip` and verify `sha256` matches the catalog (`9d713448de208489d4d6aca4defaadf9c667e0008e4f2f32f124b1242fa03c3b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/obsidian_properties_yaml_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
