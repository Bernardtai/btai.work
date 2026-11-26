# mf2_html_check

依 approach-direction 契約處理 page.html 並交付 mf2_repo…

## What it does

The agent needs workflow mf2_html_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mf2_html_check/workflow.zip` and verify `sha256` matches the catalog (`9999f473b8eff331b22feabfcf888e85043259387f51e1b052886da75218f2f6`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mf2_html_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
