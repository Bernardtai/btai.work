# open_amount_aging

依 approach-direction 契約處理 input.json 並交付 aging_r…

## What it does

The agent needs workflow open_amount_aging.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/open_amount_aging/workflow.zip` and verify `sha256` matches the catalog (`51165d706180caf59794b88f1ff502745ba4e622a9da83d3e22477605cfab211`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/open_amount_aging/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
