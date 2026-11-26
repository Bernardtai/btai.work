# jwt_read

讀取 JWT header 與 exp，可選驗簽

## What it does

The agent holds a JWT and optional public key for header/exp and signature check.

## What it does not do

不偽造

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jwt_read/workflow.zip` and verify `sha256` matches the catalog (`9bf908e6d790e661ae5db8c91c7207fa6ec82b821a3ef62f63c1a5c9f53e6fdd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jwt_read/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
