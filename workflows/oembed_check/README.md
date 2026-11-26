# oembed_check

依 approach-direction 契約處理 oembed.json 並交付 oembed…

## What it does

The agent needs workflow oembed_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/oembed_check/workflow.zip` and verify `sha256` matches the catalog (`8541091db9b00edb583016a976eab9c97071770c5173373705c98cea185704ef`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/oembed_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
