# csp_report

列出 CSP directive

## What it does

The agent has one CSP string and needs a directive listing.

## What it does not do

不建議政策

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/csp_report/workflow.zip` and verify `sha256` matches the catalog (`c20cb3f79761c9a26dd3e95e689d5b11a22537405d70bfe8c21a911f5581ebaa`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/csp_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
