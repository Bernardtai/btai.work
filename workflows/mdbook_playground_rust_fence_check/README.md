# mdbook_playground_rust_fence_check

讀取 doc.md，依 rust-lang/mdBook 慣例產出 playground_rep…

## What it does

讀取 doc.md，依 rust-lang/mdBook 慣例產出 playground_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mdbook_playground_rust_fence_check/workflow.zip` and verify `sha256` matches the catalog (`80703aa014cd2d3967e412784d51ea35f916d464fbe62470028cf7c3616115b9`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mdbook_playground_rust_fence_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
