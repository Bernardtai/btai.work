# madr_links_section_parse

讀取 adr.md，依 adr/madr 慣例產出 adr_links.json

## What it does

讀取 adr.md，依 adr/madr 慣例產出 adr_links.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/madr_links_section_parse/workflow.zip` and verify `sha256` matches the catalog (`e3a46b4be7921020d1f4b81e24177b703335a420ea3a98370fd1eebf9a8d80b5`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/madr_links_section_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
