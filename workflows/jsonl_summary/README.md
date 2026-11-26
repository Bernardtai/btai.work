# jsonl_summary

JSONL 列數與鍵統計

## What it does

The agent has one flat JSONL file and needs key presence and row count.

## What it does not do

不推 schema

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jsonl_summary/workflow.zip` and verify `sha256` matches the catalog (`7d74ad02bac90c62c15302a107427cdc8513f73281ef3f6cb78903d1c855c618`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jsonl_summary/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
