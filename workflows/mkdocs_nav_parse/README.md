# mkdocs_nav_parse

解析 `mkdocs.yml` 的 `nav`（含巢狀標題與外部 URL 標記），讀取 `doc…

## What it does

解析 `mkdocs.yml` 的 `nav`（含巢狀標題與外部 URL 標記），讀取 `docs_dir`（預設 `docs`）僅做路徑字串正規化。

## What it does not do

不跑 `mkdocs build` 不驗證 URL 連通。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/mkdocs_nav_parse/workflow.zip` and verify `sha256` matches the catalog (`fd7dfc1de4a4cb19d66f5b30dc615b09eec61c9962eb9b6ca576f176e3d6acf3`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/mkdocs_nav_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
