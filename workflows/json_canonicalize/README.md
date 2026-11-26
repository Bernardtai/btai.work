# json_canonicalize

讀取單一 JSON，以穩定鍵序寫出 canonical.json，不做 schema 驗證

## What it does

The agent has one JSON file and needs stable key-sorted JSON output without schema validation.

## What it does not do

不做 schema 驗證 不合併多檔 不改寫語意

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/json_canonicalize/workflow.zip` and verify `sha256` matches the catalog (`503ea8718b98f91afba2d7ddc7fff9c1caafdd01820d21e526b8d7cd804bd778`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/json_canonicalize/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
