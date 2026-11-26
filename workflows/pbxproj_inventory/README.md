# pbxproj_inventory

依 approach-direction 契約處理 project.pbxproj 並交付 pb…

## What it does

The agent needs workflow pbxproj_inventory.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pbxproj_inventory/workflow.zip` and verify `sha256` matches the catalog (`a97e46475d7509193d9d9feb407bb94d66537879b592804dbf7d19b7c9997491`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pbxproj_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
