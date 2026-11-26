# madr_adr_index

讀目錄清單 `paths.json`（或單一目錄路徑參數），依檔名 `NNNN-*.md` 排序…

## What it does

讀目錄清單 `paths.json`（或單一目錄路徑參數），依檔名 `NNNN-*.md` 排序，擷取標題（首個 H1）、可選 front matter 的 `status`／`date`。

## What it does not do

不套用模板填空（≠ `team_template_fill`） 不撰寫決策內文。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/madr_adr_index/workflow.zip` and verify `sha256` matches the catalog (`c0c695539c1e9ca1306731ca07c99f21230804691072fd94fd8cab503717298a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/madr_adr_index/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
