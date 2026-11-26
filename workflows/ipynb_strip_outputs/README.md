# ipynb_strip_outputs

移除 ipynb 內所有 outputs

## What it does

The agent has one notebook and needs outputs stripped without execution.

## What it does not do

不執行

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `ipynb` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ipynb_strip_outputs/workflow.zip` and verify `sha256` matches the catalog (`a99d46d81a5a91e8ebf0457f95975cb4f825f760a52f8ee479b4d818650b87b9`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ipynb_strip_outputs/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
