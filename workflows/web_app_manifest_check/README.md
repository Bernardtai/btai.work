# web_app_manifest_check

依 approach-direction 契約處理 manifest.webmanifest 並…

## What it does

The agent needs workflow web_app_manifest_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/web_app_manifest_check/workflow.zip` and verify `sha256` matches the catalog (`ec0757ab7ea1107536f230b0308e9efc2f124a6e89f6fa02cb37b879c7de750f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/web_app_manifest_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
