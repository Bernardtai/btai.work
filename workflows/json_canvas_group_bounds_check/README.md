# json_canvas_group_bounds_check

讀取 board.canvas，依 obsidianmd/jsoncanvas 慣例產出 can…

## What it does

讀取 board.canvas，依 obsidianmd/jsoncanvas 慣例產出 canvas_group_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/json_canvas_group_bounds_check/workflow.zip` and verify `sha256` matches the catalog (`3041d7bcecc610f59484f78ad3899677e641da11dae8f27328ea73a6b0da4918`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/json_canvas_group_bounds_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
