# regex_try

在樣本上回傳 regex 匹配 span

## What it does

The agent has one pattern and JSON sample strings for match spans.

## What it does not do

不當 code 執行

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/regex_try/workflow.zip` and verify `sha256` matches the catalog (`684b9a3e802aa5bd32d373537a39e09e089cf769de4e22aa916a7904e801ed1b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/regex_try/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
