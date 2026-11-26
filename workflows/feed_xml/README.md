# feed_xml

由 Agent 撰寫的 items JSON 產生 rss 或 atom

## What it does

The agent wrote feed items JSON and needs format=rss|atom XML without fetching.

## What it does not do

不抓取 URL

## Input and output

- **Input:** `{"format": "tabular-csv/1", "profile": "path"}`
- **Output:** `xml` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/feed_xml/workflow.zip` and verify `sha256` matches the catalog (`93dc15d55f74f1fbbbb5932f2a0f395418834a530e810dcf107d0c86246f1644`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/feed_xml/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
