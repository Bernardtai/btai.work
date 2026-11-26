# gitignore_match

比對 gitignore 與路徑列表

## What it does

The agent has gitignore text and a JSON path list for ignored vs not report.

## What it does not do

不掃 worktree

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gitignore_match/workflow.zip` and verify `sha256` matches the catalog (`0bb9ece913a2e3c2073899caabb98e48b1251e88d9743fdc0d2227a5a890621b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gitignore_match/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
