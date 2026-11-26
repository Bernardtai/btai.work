# jwks_pub_field

讀取單一 JWKS，參數 field 為 kid、kty、alg 或 crv，輸出該欄，私鑰參數…

## What it does

The agent needs workflow jwks_pub_field: 讀取單一 JWKS，參數 field 為 kid、kty、alg 或 crv，輸出該欄，私鑰參數不寫出。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jwks_pub_field/workflow.zip` and verify `sha256` matches the catalog (`41b09330891c0f5dc3e31d851443559f25ae13055ea4e6a76fd307d12c084f21`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jwks_pub_field/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
