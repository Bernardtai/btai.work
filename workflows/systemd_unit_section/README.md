# systemd_unit_section

讀取單一 systemd unit，參數 section 為 Unit、Service 或 In…

## What it does

The agent needs workflow systemd_unit_section: 讀取單一 systemd unit，參數 section 為 Unit、Service 或 Install，輸出該區鍵與值。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/systemd_unit_section/workflow.zip` and verify `sha256` matches the catalog (`ee634eda396430581afba0ef2536a84b029bf7cba6e79250a42d5bb6e30d7dbd`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/systemd_unit_section/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
