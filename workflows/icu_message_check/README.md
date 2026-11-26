# icu_message_check

檢查 ICU 占位與 plural 括號問題

## What it does

The agent has JSON message strings and needs broken placeholder/plural report.

## What it does not do

不改正字串

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/icu_message_check/workflow.zip` and verify `sha256` matches the catalog (`888a0180acf34e616b6cf8965914104d5ea4bc14e190d604a9928bf0e5456033`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/icu_message_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
