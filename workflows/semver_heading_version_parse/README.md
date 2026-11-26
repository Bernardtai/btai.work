# semver_heading_version_parse

讀取 doc.md，依 semver/semver 慣例產出 doc_versions.json

## What it does

讀取 doc.md，依 semver/semver 慣例產出 doc_versions.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/semver_heading_version_parse/workflow.zip` and verify `sha256` matches the catalog (`d45009952e7e88b994eac8166a1d3f8abe59e8fb8c6f89cefc8106b46c4a5002`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/semver_heading_version_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
