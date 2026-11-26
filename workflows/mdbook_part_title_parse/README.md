# mdbook_part_title_parse

讀取 SUMMARY.md，依 rust-lang/mdBook 慣例產出 part_title…

## What it does

讀取 SUMMARY.md，依 rust-lang/mdBook 慣例產出 part_titles.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mdbook_part_title_parse/workflow.zip` and verify `sha256` matches the catalog (`806c1d835e065c78fae2355d8f9bbc159f98d0689301857a3462641e7dd5652a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mdbook_part_title_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
