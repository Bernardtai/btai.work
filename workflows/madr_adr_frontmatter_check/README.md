# madr_adr_frontmatter_check

對 `file_list.json` 內各 `.md`：驗證檔名數字前綴、front matte…

## What it does

對 `file_list.json` 內各 `.md`：驗證檔名數字前綴、front matter 是否含 `status` 與 `date`（參數可關閉欄位）、必填章節標題是否存在（`## Context` 等，參數 `template_id=full\。

## What it does not do

minimal`）。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/madr_adr_frontmatter_check/workflow.zip` and verify `sha256` matches the catalog (`10266c749654de0696f38c669346c41321f7eb0e976296b84f9130d34413d048`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/madr_adr_frontmatter_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
