# ninja_log_to_trace

依 approach-direction 契約處理 .ninja_log 並交付 ninja_t…

## What it does

The agent needs workflow ninja_log_to_trace.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ninja_log_to_trace/workflow.zip` and verify `sha256` matches the catalog (`82556ec8669b3e5c6b2daacca4373f460913647587164c7984eabda016e32305`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ninja_log_to_trace/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
