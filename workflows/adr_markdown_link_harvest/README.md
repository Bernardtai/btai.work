# adr_markdown_link_harvest

讀取 file_list.json，依 architecture-decision-record…

## What it does

讀取 file_list.json，依 architecture-decision-record/architecture-decision-record 慣例產出 adr_links_index.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/adr_markdown_link_harvest/workflow.zip` and verify `sha256` matches the catalog (`123522a7ea13663094951012af08deb4dfb52517ad9e32e2520f1ae7d65cecc7`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/adr_markdown_link_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
