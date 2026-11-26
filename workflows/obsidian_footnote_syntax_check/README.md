# obsidian_footnote_syntax_check

讀取 doc.md，依 obsidianmd/obsidian-skills 慣例產出 obsi…

## What it does

讀取 doc.md，依 obsidianmd/obsidian-skills 慣例產出 obsidian_footnote_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/obsidian_footnote_syntax_check/workflow.zip` and verify `sha256` matches the catalog (`0b24071246be093cbb4c1b0b3f4a59877b32e02e3b5203c61d463e6d4d039eee`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/obsidian_footnote_syntax_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
