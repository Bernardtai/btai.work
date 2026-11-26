# rrule_expand

展開 RRULE 發生時刻

## What it does

The agent has RRULE and DTSTART and needs capped occurrence list.

## What it does not do

不寫 ics

## Input and output

- **Input:** `{"format": "tabular-csv/1", "profile": "path"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/rrule_expand/workflow.zip` and verify `sha256` matches the catalog (`c5965bfb6b4ed3921545c7c8c7c88d09f3eba35e586a991c74c00a606de12d7a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/rrule_expand/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
