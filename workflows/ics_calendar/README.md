# ics_calendar

由事件 JSON 產生 .ics

## What it does

The agent decided events JSON and needs one .ics file.

## What it does not do

不推斷與會者

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `ics` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ics_calendar/workflow.zip` and verify `sha256` matches the catalog (`af71db721a9c6be0a846f2f1a70e8bf68d2bb71573a08a20153edc84668f277f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ics_calendar/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
