# jekyll_defaults_frontmatter_merge

讀取 defaults.yml，依 jekyll/jekyll 慣例產出 defaults_me…

## What it does

讀取 defaults.yml，依 jekyll/jekyll 慣例產出 defaults_merge_report.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/jekyll_defaults_frontmatter_merge/workflow.zip` and verify `sha256` matches the catalog (`8fa2f1717cd2f9cd6d25c4a3c4a030bd7bfd630bf43be6959c2e36b4615be22a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/jekyll_defaults_frontmatter_merge/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
