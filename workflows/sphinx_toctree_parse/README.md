# sphinx_toctree_parse

讀取 index.rst，依 sphinx-doc/sphinx 慣例產出 sphinx_toc…

## What it does

讀取 index.rst，依 sphinx-doc/sphinx 慣例產出 sphinx_toctree.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sphinx_toctree_parse/workflow.zip` and verify `sha256` matches the catalog (`0b29e6c8217463e1b99646cb6eb43e050fa0d6cb15305f153a64bc5a01ef2d9a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sphinx_toctree_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
