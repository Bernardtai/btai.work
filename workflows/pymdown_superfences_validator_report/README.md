# pymdown_superfences_validator_report

讀取 doc.md，依 facelessuser/pymdown-extensions 慣例產出…

## What it does

讀取 doc.md，依 facelessuser/pymdown-extensions 慣例產出 superfences_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pymdown_superfences_validator_report/workflow.zip` and verify `sha256` matches the catalog (`647103670d2db7d41f69b5bffe3a391da20dd03094aac7fd439af99229b06729`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pymdown_superfences_validator_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
