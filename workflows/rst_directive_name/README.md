# rst_directive_name

讀取單一 rst，參數 name 為 toctree、code-block、image 或 al…

## What it does

The agent needs workflow rst_directive_name: 讀取單一 rst，參數 name 為 toctree、code-block、image 或 all，輸出指令與行號。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/rst_directive_name/workflow.zip` and verify `sha256` matches the catalog (`4f544d81ccd5987f7ec22db137048f9a44c612c02d65d9f7f7c5833bf2f65c1b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/rst_directive_name/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
