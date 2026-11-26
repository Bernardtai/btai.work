# llms_txt_check

依 approach-direction 契約處理 llms.txt 並交付 llms_repo…

## What it does

The agent needs workflow llms_txt_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/llms_txt_check/workflow.zip` and verify `sha256` matches the catalog (`e2e7e8107b6de898c89e215500b2c1f6ae1fd3a750ebb99eaae4e5de4eb59906`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/llms_txt_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
