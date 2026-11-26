# sieve_check

依 approach-direction 契約處理 filter.sieve 並交付 sieve…

## What it does

The agent needs workflow sieve_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sieve_check/workflow.zip` and verify `sha256` matches the catalog (`54193821a7227424eafd206edb7c1840e9dcb0473328e0fe12289b5552e71967`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sieve_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
