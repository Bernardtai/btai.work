# three_live_export

使用者的 AI 已寫好一份 three-live 子集的 scene.js；工作流只跑 thre…

## What it does

The agent already has one three-live scene.js and needs a single export via three-live-cli, not scene authoring or LLM.

## What it does not do

不呼叫模型 不寫場景 不做 from-image 不做貼圖烘焙 不開 MCP 不做 Android/iOS App。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `png` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/three_live_export/workflow.zip` and verify `sha256` matches the catalog (`aad103a540b71de13ca943f4ea9b66352e635302e9d7fa59114b26846ee25b8d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/three_live_export/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
