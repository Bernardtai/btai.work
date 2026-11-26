# toolchain_version_file

依 approach-direction 契約處理 input.json 並交付 toolcha…

## What it does

The agent needs workflow toolchain_version_file.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/toolchain_version_file/workflow.zip` and verify `sha256` matches the catalog (`5a601d6670db6b668b0ad14df6f64ed92ec4c803b6e92bd1a14c309d571761c6`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/toolchain_version_file/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
