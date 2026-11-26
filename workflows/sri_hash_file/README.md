# sri_hash_file

計算單檔 Subresource Integrity token

## What it does

The agent has a local asset file and needs one SRI integrity line.

## What it does not do

不改 HTML 不抓 URL（有 file_fingerprint 管 SHA-256 十六進位）。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sri_hash_file/workflow.zip` and verify `sha256` matches the catalog (`ad81160282b8c40c8b68aa790622819d0a3c5417b5da37a2bac4dc65d8a7715a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sri_hash_file/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
