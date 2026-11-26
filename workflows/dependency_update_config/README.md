# dependency_update_config

依 approach-direction 契約處理 dependabot.yml 並交付 dep…

## What it does

The agent needs workflow dependency_update_config.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dependency_update_config/workflow.zip` and verify `sha256` matches the catalog (`a5370c9d10cb690472a1edd8d2da3f2cfb6aaed9a777aeacd95bab95a1b16c91`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dependency_update_config/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
