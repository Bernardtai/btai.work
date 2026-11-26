# sms_pdu_decode

依 approach-direction 契約處理 pdus.txt 並交付 pdu_summa…

## What it does

The agent needs workflow sms_pdu_decode.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sms_pdu_decode/workflow.zip` and verify `sha256` matches the catalog (`9b02578b2675b8511f74d5f4ce2949c84f9b459ca4dcf44240f7f00200267d40`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sms_pdu_decode/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
