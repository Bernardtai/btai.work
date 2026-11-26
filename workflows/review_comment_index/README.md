# review_comment_index

依 approach-direction 契約處理 pull_review_comments.j…

## What it does

The agent needs workflow review_comment_index.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/review_comment_index/workflow.zip` and verify `sha256` matches the catalog (`6b50069aa9b3ba8005975df3023e0f85b73cafaee76ec3f300b9399d2d90ecda`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/review_comment_index/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
