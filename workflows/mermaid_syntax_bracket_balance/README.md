# mermaid_syntax_bracket_balance

讀取 diagram.mmd，依 mermaid-js/mermaid 慣例產出 mermaid…

## What it does

讀取 diagram.mmd，依 mermaid-js/mermaid 慣例產出 mermaid_balance_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mermaid_syntax_bracket_balance/workflow.zip` and verify `sha256` matches the catalog (`65c42068f87cc1ebce2fe980a29fb49099eba4a61d7b8bc229967e2d864a0bf1`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mermaid_syntax_bracket_balance/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
