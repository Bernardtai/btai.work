# bibliography_format

Bibliography APA format

## What it does

The agent has DOIs or BibTeX entries and needs APA-formatted bibliography output.

## What it does not do

搜尋文獻資料庫 撰寫摘要 編造缺欄或假引用

## Input and output

- **Input:** `{"format": "bibtex/1", "profile": "path"}`
- **Output:** `bib` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/bibliography_format/workflow.zip` and verify `sha256` matches the catalog (`e0490388d0f9817cb7da03442613150eeb802ecb8d4a84a3c0213cdfd047ed84`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/bibliography_format/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
