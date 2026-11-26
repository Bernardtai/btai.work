# sql_hazard_report

列出 SQL 中 DROP/TRUNCATE/未限定 DELETE

## What it does

The agent has one SQL file and needs DROP/TRUNCATE/unqualified DELETE report.

## What it does not do

不執行 SQL

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sql_hazard_report/workflow.zip` and verify `sha256` matches the catalog (`b56df3ccbb418a8c378f58e18d334d4beeec5fed66aa229ff2d5cdfab1d9fecd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sql_hazard_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
