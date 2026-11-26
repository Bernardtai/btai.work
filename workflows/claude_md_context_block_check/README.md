# claude_md_context_block_check

讀取 CLAUDE.md，依 anthropics/skills 慣例產出 claude_md_…

## What it does

讀取 CLAUDE.md，依 anthropics/skills 慣例產出 claude_md_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/claude_md_context_block_check/workflow.zip` and verify `sha256` matches the catalog (`8dffcc72153072a761fd596937673c3b24d42c53bcc4df0f5fa1299f40e9b41b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/claude_md_context_block_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
