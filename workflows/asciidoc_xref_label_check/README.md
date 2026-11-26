# asciidoc_xref_label_check

讀取 doc.adoc，依 asciidoctor/asciidoctor 慣例產出 adoc_…

## What it does

讀取 doc.adoc，依 asciidoctor/asciidoctor 慣例產出 adoc_xref_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/asciidoc_xref_label_check/workflow.zip` and verify `sha256` matches the catalog (`993eb12afb002b4f5225c75865a45f33b4196deb81976a65d75318256e8c8a58`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/asciidoc_xref_label_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
