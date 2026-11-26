# redirect_file

由 CSV/JSON 產生 redirects 設定檔

## What it does

The agent has from/to/status rows and needs one redirects file via format.

## What it does not do

不套用 redirect

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/redirect_file/workflow.zip` and verify `sha256` matches the catalog (`88958468ef8f26da4b8ba0d68b56972b3f9a3d6e097daa887d813f6e3f67d5be`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/redirect_file/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
