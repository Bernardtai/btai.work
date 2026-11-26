# mkdocs_docs_orphan_check

比對 `mkdocs_nav_tree.json` 與 `docs_manifest.json`

## What it does

比對 `mkdocs_nav_tree.json` 與 `docs_manifest.json`。

## What it does not do

不寫入 `not_in_nav` 不自動生成 nav。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mkdocs_docs_orphan_check/workflow.zip` and verify `sha256` matches the catalog (`79e2637d0308c42b870a61bdca526c9ec5cecfb2189766c817dc2d70758cb1ef`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mkdocs_docs_orphan_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
