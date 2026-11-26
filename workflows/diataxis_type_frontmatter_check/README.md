# diataxis_type_frontmatter_check

讀單一 `.md`，解析 YAML front matter 的 `type`（參數 `fiel…

## What it does

讀單一 `.md`，解析 YAML front matter 的 `type`（參數 `field` 可改鍵名），檢查值是否屬於 `tutorial`／`how-to`／`reference`／`explanation`。

## What it does not do

不自動猜測象限 不改寫正文 不翻譯。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/diataxis_type_frontmatter_check/workflow.zip` and verify `sha256` matches the catalog (`8904c9af0f3d6ab0a86e924d1dcaa02c863fd18d76042d55d2de118094fca6b2`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/diataxis_type_frontmatter_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
