# ads_txt_emit

依 approach-direction 契約處理 ads.json 並交付 ads.txt

## What it does

The agent needs workflow ads_txt_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ads_txt_emit/workflow.zip` and verify `sha256` matches the catalog (`8fb67382986bdd13ebe43c149c5e53f8b0172636690667c77a5d5fc5bab1f9be`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ads_txt_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
