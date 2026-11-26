# link_a11y_report

Link and a11y HTML report

## What it does

The agent has a single local HTML file and needs a fixed-checklist accessibility and link-text report.

## What it does not do

抓取外站或遠端 URL 爬取或批次驗證死連結 內嵌第三方全站掃描引擎 取代 website_prelaunch_precheck（二者分工不同）

## Input and output

- **Input:** `{"format": "local-html/1", "profile": "path"}`
- **Output:** `html` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/link_a11y_report/workflow.zip` and verify `sha256` matches the catalog (`b5e1f852aafd7560340ba3f69c57eeb11a6d8e247ca66540b818b2b1095ce54e`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/link_a11y_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
