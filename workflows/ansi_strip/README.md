# ansi_strip

剝除 ANSI 控制碼

## What it does

The agent has text with ANSI codes and needs plain text.

## What it does not do

不解日誌

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ansi_strip/workflow.zip` and verify `sha256` matches the catalog (`7f3377fc604b461182037cf337aac3c238d11c31a55793387efc0e9206015cef`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ansi_strip/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
