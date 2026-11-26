# precommit_doc_filename_regex_check

讀取 paths.json，依 pre-commit/pre-commit 慣例產出 preco…

## What it does

讀取 paths.json，依 pre-commit/pre-commit 慣例產出 precommit_path_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/precommit_doc_filename_regex_check/workflow.zip` and verify `sha256` matches the catalog (`5714de6cde9b5a6778b38df172f82375aa2bda46262d7bb8a55f9cb26fbbb8ce`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/precommit_doc_filename_regex_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
