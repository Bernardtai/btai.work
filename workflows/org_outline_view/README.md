# org_outline_view

讀取單一 Org，參數 view 為 headings、todo 或 drawers，輸出層級、…

## What it does

The agent needs workflow org_outline_view: 讀取單一 Org，參數 view 為 headings、todo 或 drawers，輸出層級、關鍵字或抽屜名稱。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/org_outline_view/workflow.zip` and verify `sha256` matches the catalog (`218e595ce462179a1832896bd6feb66afd8b794a09dd3ac0684e9477b7ca277b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/org_outline_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
