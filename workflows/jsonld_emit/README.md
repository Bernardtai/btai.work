# jsonld_emit

依 approach-direction 契約處理 fields.json 並交付 struct…

## What it does

The agent needs workflow jsonld_emit.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jsonld_emit/workflow.zip` and verify `sha256` matches the catalog (`33676557c20de5b94f74eac3219a86d754664fcfa9f179ed1dfda9d22b1054fc`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jsonld_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
