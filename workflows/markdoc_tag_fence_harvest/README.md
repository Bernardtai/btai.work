# markdoc_tag_fence_harvest

讀取 doc.md，依 markdoc/markdoc 慣例產出 markdoc_tags.js…

## What it does

讀取 doc.md，依 markdoc/markdoc 慣例產出 markdoc_tags.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/markdoc_tag_fence_harvest/workflow.zip` and verify `sha256` matches the catalog (`eac66623e405efe191d7a6d05ed72eefaf11a3d8f977b52d603928776277d014`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/markdoc_tag_fence_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
