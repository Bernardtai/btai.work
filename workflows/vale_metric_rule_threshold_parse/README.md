# vale_metric_rule_threshold_parse

讀取 rule.md.yml，依 vale-cli/vale 慣例產出 vale_metric_…

## What it does

讀取 rule.md.yml，依 vale-cli/vale 慣例產出 vale_metric_rule.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/vale_metric_rule_threshold_parse/workflow.zip` and verify `sha256` matches the catalog (`53560b5d965d7b54c934ea5d0aea7e2d311d7762c0b5589d85fb261f8dccdfa8`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/vale_metric_rule_threshold_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
