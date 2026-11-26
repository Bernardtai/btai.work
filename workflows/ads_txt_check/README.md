# ads_txt_check

依 approach-direction 契約處理 ads.txt 並交付 ads_report…

## What it does

The agent needs workflow ads_txt_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ads_txt_check/workflow.zip` and verify `sha256` matches the catalog (`88d91ddbe19f5738d8547182c2991471ff49ba60e6256bfcfdf97d70c5f34dfd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ads_txt_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
