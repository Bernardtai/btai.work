# agents_md_required_sections_check

讀取 AGENTS.md，依 agentskills/agentskills 慣例產出 agen…

## What it does

讀取 AGENTS.md，依 agentskills/agentskills 慣例產出 agents_md_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/agents_md_required_sections_check/workflow.zip` and verify `sha256` matches the catalog (`ec2ff187259be1c8abccc29c94e3499ee4478adcc168edae44d0fddb967e941f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/agents_md_required_sections_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
