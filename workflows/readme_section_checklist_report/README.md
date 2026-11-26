# readme_section_checklist_report

讀 `sections.json`（期望 H2 標題字串列表）與 `README.md`，比對標…

## What it does

讀 `sections.json`（期望 H2 標題字串列表）與 `README.md`，比對標題是否存在（參數 `case_insensitive`）。

## What it does not do

不撰寫 README 不評估行文品質。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/readme_section_checklist_report/workflow.zip` and verify `sha256` matches the catalog (`205c52ba8e5cb8af5b0b4fe8b3e9bf4fa96798fd9402ec548e82c7c8fe644180`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/readme_section_checklist_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
