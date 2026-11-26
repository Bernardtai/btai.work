# diataxis_nav_label_harvest

讀取 nav.json，依 Diátaxis 慣例產出 diataxis_nav.json

## What it does

讀取 nav.json，依 Diátaxis 慣例產出 diataxis_nav.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/diataxis_nav_label_harvest/workflow.zip` and verify `sha256` matches the catalog (`058150fcbf82644dab3847dd604d65129185dd634c5884929ae4ae05f5ed6dc5`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/diataxis_nav_label_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
