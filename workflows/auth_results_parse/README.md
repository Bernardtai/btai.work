# auth_results_parse

依 approach-direction 契約處理 message.eml 並交付 auth_r…

## What it does

The agent needs workflow auth_results_parse.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/auth_results_parse/workflow.zip` and verify `sha256` matches the catalog (`fe3d0924af9d970c13cfbce922cb481fc08bf3a5b68982d299d29b9ab3a25b4f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/auth_results_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
