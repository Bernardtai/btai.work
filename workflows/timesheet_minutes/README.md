# timesheet_minutes

依打卡起迄計算整分鐘並列出重疊

## What it does

The agent has clock entries JSON and needs minutes rollup and overlaps.

## What it does not do

不算薪 不做法定工時解釋。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/timesheet_minutes/workflow.zip` and verify `sha256` matches the catalog (`b7f5f4738fc1bb7f7ade017744dc81a00c946e389ab754f52e816c363dd95aa5`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/timesheet_minutes/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
