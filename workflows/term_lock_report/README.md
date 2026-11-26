# term_lock_report

術語表對正文精確命中報告

## What it does

The agent has glossary JSON and text for exact term drift report.

## What it does not do

不改寫

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/term_lock_report/workflow.zip` and verify `sha256` matches the catalog (`f12e35df63a734a999ea96228e5b315db39d65790a69fb96bbbd9ff4abaa6eab`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/term_lock_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
