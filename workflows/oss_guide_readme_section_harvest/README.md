# oss_guide_readme_section_harvest

讀取 README.md，依 github/opensource.guide 慣例產出 oss_…

## What it does

讀取 README.md，依 github/opensource.guide 慣例產出 oss_readme_sections.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/oss_guide_readme_section_harvest/workflow.zip` and verify `sha256` matches the catalog (`70695b23179603e5bdf11673c249771fd79c19471d5493dca3531f7e1564f776`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/oss_guide_readme_section_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
