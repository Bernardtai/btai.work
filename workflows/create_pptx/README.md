# create_pptx

Markdown 到投影片

## What it does

The agent has deck Markdown to turn into slides.

## What it does not do

動畫網頁 語音 AI 網站介面 YouTube 新聞影片 不做 YouTube 動畫 不把 beautifului 當主題 BeautifulUI、Skillry、HyperFrames

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "deck"}`
- **Output:** `pptx` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/create_pptx/workflow.zip` and verify `sha256` matches the catalog (`43b4a149cca9d919b09216d0ceeff1571a43f45e8b6d70363183d57e3848321d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/create_pptx/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
