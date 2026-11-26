# oss_guide_code_of_conduct_link_check

讀取 README.md，依 github/opensource.guide 慣例產出 coc_…

## What it does

讀取 README.md，依 github/opensource.guide 慣例產出 coc_link_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/oss_guide_code_of_conduct_link_check/workflow.zip` and verify `sha256` matches the catalog (`c8fbe3dd956155e7df4a7caa0e6f2c5acad7c97a67a878da5b808c7825187f7e`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/oss_guide_code_of_conduct_link_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
