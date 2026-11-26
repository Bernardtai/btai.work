# log_slice

依時間窗輸出 log 行

## What it does

The agent has one log with documented timestamp format and a time window.

## What it does not do

不解事件

## Input and output

- **Input:** `{"format": "tabular-csv/1", "profile": "path"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/log_slice/workflow.zip` and verify `sha256` matches the catalog (`b37921b4228f4f730b17f765338cbc0e58076db79202bac28b11661cacc6396c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/log_slice/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
