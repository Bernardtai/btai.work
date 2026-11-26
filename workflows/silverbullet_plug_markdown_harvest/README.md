# silverbullet_plug_markdown_harvest

讀取 doc.md，依 silverbulletmd/silverbullet 慣例產出 sb_…

## What it does

讀取 doc.md，依 silverbulletmd/silverbullet 慣例產出 sb_plugs.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/silverbullet_plug_markdown_harvest/workflow.zip` and verify `sha256` matches the catalog (`111f6c9a8b2d722eb6289dd2cc090ccb28911fb9e468d4a93c521fde4bba5455`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/silverbullet_plug_markdown_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
