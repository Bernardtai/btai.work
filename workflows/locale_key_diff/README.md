# locale_key_diff

比對兩份扁平 locale JSON 鍵差異

## What it does

The agent has two flat locale JSON files and needs missing/extra key report.

## What it does not do

不翻譯

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/locale_key_diff/workflow.zip` and verify `sha256` matches the catalog (`20319a81db1c45e4962d5fc68657d7d727ea81e966b446a8bf6124dd0eed9c93`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/locale_key_diff/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
