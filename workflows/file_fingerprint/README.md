# file_fingerprint

讀取單一本地檔，輸出大小、SHA-256、魔數與副檔名是否相符的 JSON，不開封存、不剖析內文

## What it does

The agent has one local file and needs a fingerprint JSON, not archive listing or content parsing.

## What it does not do

不列舉 zip／tar 成員 不解析檔案內文 不掃目錄批次 不摘要或改寫檔案

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/file_fingerprint/workflow.zip` and verify `sha256` matches the catalog (`f405dee9898803a87f7158d8d7a25b58f5c300d470cfd5379f23689a3bc09393`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/file_fingerprint/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
