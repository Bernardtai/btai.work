# openpgp_pubkey_inspect

依 approach-direction 契約處理 key.asc 並交付 pgp_report…

## What it does

The agent needs workflow openpgp_pubkey_inspect.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/openpgp_pubkey_inspect/workflow.zip` and verify `sha256` matches the catalog (`c6a5b7fc7b65e483c805f8cb132740e593403de3b80c7d7021fbfe927d340173`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/openpgp_pubkey_inspect/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
