# renovate_config_view

讀取單一 renovate.json，參數 view 為 extends、packageRule…

## What it does

The agent needs workflow renovate_config_view: 讀取單一 renovate.json，參數 view 為 extends、packageRules 或 schedule，輸出該段 JSON。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/renovate_config_view/workflow.zip` and verify `sha256` matches the catalog (`ba641414d56517a81002bb487a355e4869a36ad2adfec26f268eb3b9621cec55`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/renovate_config_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
