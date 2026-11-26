# diataxis_corpus_type_report

讀 `file_list.json`（相對路徑陣列），逐檔擷取 `type` 與與檔名，輸出統計…

## What it does

讀 `file_list.json`（相對路徑陣列），逐檔擷取 `type` 與與檔名，輸出統計與缺 front matter／缺 `type` 列表。

## What it does not do

不重新分類內容 不連線 不產生 HTML 站點。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/diataxis_corpus_type_report/workflow.zip` and verify `sha256` matches the catalog (`be2ec4ff36af505144328f71ae6e221f7f530bfc92d7039ee02b1a28558e69cd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/diataxis_corpus_type_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
