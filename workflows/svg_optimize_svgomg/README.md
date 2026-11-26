# svg_optimize_svgomg

以 SVGO 預設 preset（SVGOMG 背後同一引擎）優化使用者交出的單一 SVG 檔

## What it does

The agent has one SVG file and needs SVGO default optimization, not redraw or batch.

## What it does not do

不重畫或替換圖形 不套品牌或 logo 不讀取整個專案批次處理 不把 SVGO 外掛拆成多條 id 不以報告或 JSON 取代 SVG 為唯一交付 不對非 SVG 輸入靜默通過

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `svg` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/svg_optimize_svgomg/workflow.zip` and verify `sha256` matches the catalog (`1f1b9efae7239a56ca4de7d9fd1ab650290f2613cd409e54f61b57a800712e28`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/svg_optimize_svgomg/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
