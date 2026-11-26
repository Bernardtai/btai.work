# rfc_unresolved_issue_harvest

讀取 rfc.md，依 rust-lang/rfcs 慣例產出 rfc_open_refs.js…

## What it does

讀取 rfc.md，依 rust-lang/rfcs 慣例產出 rfc_open_refs.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/rfc_unresolved_issue_harvest/workflow.zip` and verify `sha256` matches the catalog (`0ea1de3737e38d3e8cc538643df9682e6c2ef5e3abe8ef9119d4e977d5b26f72`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/rfc_unresolved_issue_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
