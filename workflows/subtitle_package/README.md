# subtitle_package

Subtitle SRT/VTT package

## What it does

The agent already has timed subtitle cues and needs non-overlapping SRT and VTT files.

## What it does not do

語音轉文字 翻譯 壓進影片或燒錄字幕

## Input and output

- **Input:** `{"format": "subtitle-timed/1", "profile": "path"}`
- **Output:** `srt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/subtitle_package/workflow.zip` and verify `sha256` matches the catalog (`7faf98d3063cdcf73e10a0ff1f3fd6e83fa8818cb1ed850f64bd5f7ac0f124fc`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/subtitle_package/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
