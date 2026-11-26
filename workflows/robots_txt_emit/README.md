# robots_txt_emit

依分組 JSON 寫出 robots.txt

## What it does

The agent has robots groups JSON and needs a robots.txt file.

## What it does not do

不抓站 不寫註解 不猜目錄規則。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/robots_txt_emit/workflow.zip` and verify `sha256` matches the catalog (`1aa05fd71f75874746fa58138eb5ea9ec064dc5ddfb1c095db3fd1e1a2ff8b0a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/robots_txt_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
