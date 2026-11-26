# adr_template_section_inventory

讀取 template.md，依 architecture-decision-record/ar…

## What it does

讀取 template.md，依 architecture-decision-record/architecture-decision-record 慣例產出 adr_template_sections.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/adr_template_section_inventory/workflow.zip` and verify `sha256` matches the catalog (`b6da9f54a32fb5a69360aa9b57e2c4daa8506ed03ba3078268541bb340be7e2d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/adr_template_section_inventory/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
