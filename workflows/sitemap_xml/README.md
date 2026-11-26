# sitemap_xml

由 URL JSON 產生 sitemap.xml

## What it does

The agent wrote a JSON URL list and needs sitemap.xml without crawling.

## What it does not do

不爬站

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `xml` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sitemap_xml/workflow.zip` and verify `sha256` matches the catalog (`b192e654379b1e7d76a24d94967c278458274af5fc076a8b6350976b60d1d186`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sitemap_xml/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
