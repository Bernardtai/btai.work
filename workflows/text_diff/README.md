# text_diff

產生兩份文字檔的 unified diff

## What it does

The agent has before and after text files and needs one unified diff.

## What it does not do

不合併 不掃目錄

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `patch` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/text_diff/workflow.zip` and verify `sha256` matches the catalog (`ad436743194000e2c7aa53b7ce2be0c2fda6b995751d85aab836cc557d9a77e0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/text_diff/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
