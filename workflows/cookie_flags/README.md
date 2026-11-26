# cookie_flags

報告 Set-Cookie 缺少的旗標

## What it does

The agent has JSON Set-Cookie strings and needs missing Secure/HttpOnly/SameSite report.

## What it does not do

不套用

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/cookie_flags/workflow.zip` and verify `sha256` matches the catalog (`91feac3f478dbf9ac2c9a12709b10303d89e6a750cf190c58cbc4caabf3d1a10`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/cookie_flags/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
