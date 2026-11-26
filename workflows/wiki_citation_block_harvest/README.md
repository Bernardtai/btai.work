# wiki_citation_block_harvest

讀取 doc.md，依 AgriciDaniel/claude-obsidian 慣例產出 wi…

## What it does

讀取 doc.md，依 AgriciDaniel/claude-obsidian 慣例產出 wiki_citations.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/wiki_citation_block_harvest/workflow.zip` and verify `sha256` matches the catalog (`0f8672f7d6179c7d7d2005432c245c4147c3444e24d5f3de9d71587b2aeab707`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/wiki_citation_block_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
