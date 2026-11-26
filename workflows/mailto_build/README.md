# mailto_build

將草稿 JSON 組成一條 mailto URI 並回報長度

## What it does

The agent has recipient addresses and needs one mailto URI plus length check.

## What it does not do

不開啟郵件客戶端 不接受附件 不截斷 URI。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mailto_build/workflow.zip` and verify `sha256` matches the catalog (`2adf6e9cf04b6bdfe3b750ed725b522fb74a4bfe779e868c6ff8a715a83f99fa`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mailto_build/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
