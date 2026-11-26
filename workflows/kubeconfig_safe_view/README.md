# kubeconfig_safe_view

讀取單一 kubeconfig，參數 view 為 contexts、clusters 或 us…

## What it does

The agent needs workflow kubeconfig_safe_view: 讀取單一 kubeconfig，參數 view 為 contexts、clusters 或 user_names，憑證與權杖不寫入輸出。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/kubeconfig_safe_view/workflow.zip` and verify `sha256` matches the catalog (`dfb21f509b512e6b984e6495cac8f0b8861480c32103cff7ef5fd5bdb968e21b`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/kubeconfig_safe_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
