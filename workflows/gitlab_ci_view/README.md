# gitlab_ci_view

讀取單一 GitLab CI 檔，參數 view 為 stages、jobs 或 needs，輸…

## What it does

The agent needs workflow gitlab_ci_view: 讀取單一 GitLab CI 檔，參數 view 為 stages、jobs 或 needs，輸出該視圖。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gitlab_ci_view/workflow.zip` and verify `sha256` matches the catalog (`0e455f75fc48b3dc48f7dcfb54c7970a55d759e6d73905b4f4202dcd351e96b0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gitlab_ci_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
