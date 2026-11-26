# sphinx_conf_inventory

讀取 conf.py，依 sphinx-doc/sphinx 慣例產出 sphinx_conf.…

## What it does

讀取 conf.py，依 sphinx-doc/sphinx 慣例產出 sphinx_conf.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/sphinx_conf_inventory/workflow.zip` and verify `sha256` matches the catalog (`7ce7d2509554c8b9619e9bed48c4a218ad44c772c2a4bfc15061444add4189c2`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/sphinx_conf_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
