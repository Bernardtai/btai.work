# mermaid_diagram_export

Mermaid diagram export

## What it does

The agent already has Mermaid source and needs a standalone SVG export.

## What it does not do

替使用者決定圖的內容或結構 轉成簡報投影片

## Input and output

- **Input:** `{"format": "mermaid-source/1", "profile": "path"}`
- **Output:** `svg` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mermaid_diagram_export/workflow.zip` and verify `sha256` matches the catalog (`552e099fb1710969cd72bbe70a0ef49c15e03ab8a5ba9ed1662550957193dcb9`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mermaid_diagram_export/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
