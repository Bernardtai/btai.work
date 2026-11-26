# thoughtbot_readme_attribution_check

讀取 README.md，依 thoughtbot/guides 慣例產出 attributio…

## What it does

讀取 README.md，依 thoughtbot/guides 慣例產出 attribution_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/thoughtbot_readme_attribution_check/workflow.zip` and verify `sha256` matches the catalog (`2bcd00b8b01daa76333f9b3ac73d15cb3bcf32b00273829a3b8242cb8147824f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/thoughtbot_readme_attribution_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
