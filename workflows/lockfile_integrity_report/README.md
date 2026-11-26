# lockfile_integrity_report

依 approach-direction 契約處理 input.json 並交付 lockfil…

## What it does

The agent needs workflow lockfile_integrity_report.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/lockfile_integrity_report/workflow.zip` and verify `sha256` matches the catalog (`601186c12b34e92351cbc9471771e903783c58a6596abdfad7493801267d01de`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/lockfile_integrity_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
