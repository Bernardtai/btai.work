# obsidian_embed_wikilink_harvest

讀取 file_list.json，依 obsidianmd/obsidian-skills 慣…

## What it does

讀取 file_list.json，依 obsidianmd/obsidian-skills 慣例產出 embed_links.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/obsidian_embed_wikilink_harvest/workflow.zip` and verify `sha256` matches the catalog (`1d046fe0a14d992fc33372772d1372c96a793504741975eb6612a850d7233100`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/obsidian_embed_wikilink_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
