# sms_segment

依 approach-direction 契約處理 text.txt 並交付 segments.…

## What it does

The agent needs workflow sms_segment.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sms_segment/workflow.zip` and verify `sha256` matches the catalog (`3dc57f7e5486566912c3cb4051296040ab28c58383c029fd8de65e43cfdcc177`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sms_segment/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
