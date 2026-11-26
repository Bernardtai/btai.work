# obsidian_pdf_page_embed_check

讀取 doc.md，依 obsidianmd/obsidian-skills 慣例產出 pdf_…

## What it does

讀取 doc.md，依 obsidianmd/obsidian-skills 慣例產出 pdf_embed_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/obsidian_pdf_page_embed_check/workflow.zip` and verify `sha256` matches the catalog (`ce094738825a170773ecec9001d37d9914893150a8108fa2e852ef41c64989be`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/obsidian_pdf_page_embed_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
