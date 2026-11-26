# exif_ifd_tags

讀取單一 JPEG，參數 ifd 為 image、exif 或 gps，輸出該區標籤與值

## What it does

The agent needs workflow exif_ifd_tags: 讀取單一 JPEG，參數 ifd 為 image、exif 或 gps，輸出該區標籤與值。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/exif_ifd_tags/workflow.zip` and verify `sha256` matches the catalog (`353375938f41ba0e515a0db494ffb47e93110d297dffea2261d7aaf3896d903f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/exif_ifd_tags/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
