# docusaurus_blog_frontmatter_check

讀取 post.md，依 meta/docusaurus 慣例產出 blog_frontmatt…

## What it does

讀取 post.md，依 meta/docusaurus 慣例產出 blog_frontmatter_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/docusaurus_blog_frontmatter_check/workflow.zip` and verify `sha256` matches the catalog (`752503f4eb9df217563ee902866ed47605fd380cbd1b210bd5870d715ee46607`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/docusaurus_blog_frontmatter_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
