# format_flowed

依 approach-direction 契約處理 body.txt 並交付 flowed_re…

## What it does

The agent needs workflow format_flowed.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/format_flowed/workflow.zip` and verify `sha256` matches the catalog (`3c79af177b8d2916d4881398d85dee533a904100e0a6e5e12a4a7362708d7833`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/format_flowed/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
