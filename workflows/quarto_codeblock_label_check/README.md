# quarto_codeblock_label_check

讀取 doc.qmd，依 quarto-dev/quarto-cli 慣例產出 quarto_l…

## What it does

讀取 doc.qmd，依 quarto-dev/quarto-cli 慣例產出 quarto_labels_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/quarto_codeblock_label_check/workflow.zip` and verify `sha256` matches the catalog (`37a590fe51f9f4de529322a1f8141814234fc6bb49ed94a6324b31a661cfae04`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/quarto_codeblock_label_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
