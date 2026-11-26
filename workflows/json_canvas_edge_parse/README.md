# json_canvas_edge_parse

讀取 board.canvas，依 obsidianmd/jsoncanvas 慣例產出 can…

## What it does

讀取 board.canvas，依 obsidianmd/jsoncanvas 慣例產出 canvas_edges.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/json_canvas_edge_parse/workflow.zip` and verify `sha256` matches the catalog (`db5275ade66086378661b3bcf19780b040b8016f083805f021e142dc84a9c0a0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/json_canvas_edge_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
