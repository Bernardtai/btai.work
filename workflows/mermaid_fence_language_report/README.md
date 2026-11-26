# mermaid_fence_language_report

讀取 doc.md，依 mermaid-js/mermaid 慣例產出 mermaid_fenc…

## What it does

讀取 doc.md，依 mermaid-js/mermaid 慣例產出 mermaid_fence_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mermaid_fence_language_report/workflow.zip` and verify `sha256` matches the catalog (`cc99f3bb3bde5d97b97ec80deea33371eaba6d30a2a0aca822fa6aca821257e4`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mermaid_fence_language_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
