# har_summary

HAR 請求計數與最慢清單

## What it does

The agent has one HAR file and needs counts and slowest requests.

## What it does not do

不抓網

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/har_summary/workflow.zip` and verify `sha256` matches the catalog (`9137354b543903efae840911235a70fb81eb1a1908f273b01b0acc83ba92950c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/har_summary/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
