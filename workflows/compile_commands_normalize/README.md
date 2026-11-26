# compile_commands_normalize

依 approach-direction 契約處理 compile_commands.json …

## What it does

The agent needs workflow compile_commands_normalize.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/compile_commands_normalize/workflow.zip` and verify `sha256` matches the catalog (`e52dac140ecdb81164251e273b5cef7620d2a43b26ab62af0a18680448d98c2c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/compile_commands_normalize/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
