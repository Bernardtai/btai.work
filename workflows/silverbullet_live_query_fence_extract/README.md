# silverbullet_live_query_fence_extract

讀取 doc.md，依 silverbulletmd/silverbullet 慣例產出 sb_…

## What it does

讀取 doc.md，依 silverbulletmd/silverbullet 慣例產出 sb_queries.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/silverbullet_live_query_fence_extract/workflow.zip` and verify `sha256` matches the catalog (`981d77ccb81ab88d4ff21d3f3f6bf0998903a9c2399823e8c576e57089069d82`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/silverbullet_live_query_fence_extract/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
