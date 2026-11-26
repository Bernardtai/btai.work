# security_txt_check

依 approach-direction 契約處理 security.txt 並交付 secur…

## What it does

The agent needs workflow security_txt_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/security_txt_check/workflow.zip` and verify `sha256` matches the catalog (`39b1c97dddf38e4e9ab19f59059e32857a9f0865633608b14efa8289dbc51f1a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/security_txt_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
