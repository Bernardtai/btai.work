# vale_scopes_frontmatter_parse

讀取 doc.md，依 vale-cli/vale 慣例產出 vale_scopes.json

## What it does

讀取 doc.md，依 vale-cli/vale 慣例產出 vale_scopes.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/vale_scopes_frontmatter_parse/workflow.zip` and verify `sha256` matches the catalog (`be0e3910d41bc3035f4fc97b458d4398357424a93ede22fdb3f4b6ab2bf4393c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/vale_scopes_frontmatter_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
