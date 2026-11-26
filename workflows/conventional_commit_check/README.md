# conventional_commit_check

Conventional Commit 語法檢查

## What it does

The agent has one commit message and needs pass/fail against conventional grammar.

## What it does not do

不改寫

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/conventional_commit_check/workflow.zip` and verify `sha256` matches the catalog (`7dca43b580f52a017f6c7ac4191bd697e3e5eab634099e0c9aeea2bd17e10f0b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/conventional_commit_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
