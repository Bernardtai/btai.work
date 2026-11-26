# madr_heading_check

讀取 adr.md，參數 section 指定章節鍵（decision_outcome、cons…

## What it does

讀取 adr.md，參數 section 指定章節鍵（decision_outcome、consequences），輸出 madr_heading_check.json。

## What it does not do

不評估決策內容。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/madr_heading_check/workflow.zip` and verify `sha256` matches the catalog (`2f5c5819b8192b9cceb3368357f7df9ddd6e6657f4579368c4cf10800ed47eea`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/madr_heading_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
