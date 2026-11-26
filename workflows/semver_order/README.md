# semver_order

排序版本並標無效

## What it does

The agent has JSON version strings and needs sorted plus invalids.

## What it does not do

不 bump

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/semver_order/workflow.zip` and verify `sha256` matches the catalog (`397e1722c69a817a0482c4b10663de60875fe5109b28e11eab665d20fd25c52d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/semver_order/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
