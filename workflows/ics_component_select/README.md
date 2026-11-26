# ics_component_select

讀取單一 iCalendar，參數 component 為 VEVENT、VTODO 或 VJO…

## What it does

The agent needs workflow ics_component_select: 讀取單一 iCalendar，參數 component 為 VEVENT、VTODO 或 VJOURNAL，輸出該類的 UID、起迄與摘要 JSON。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ics_component_select/workflow.zip` and verify `sha256` matches the catalog (`909a6d5990d4af85736550c234f5f1d1491a92cf1e418ad44f2bd7288a9bc599`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ics_component_select/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
