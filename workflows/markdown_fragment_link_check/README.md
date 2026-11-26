# markdown_fragment_link_check

讀單一 `doc.md`，以選定 slugger 驗證 fragment 是否存在（含重複標題 …

## What it does

讀單一 `doc.md`，以選定 slugger 驗證 fragment 是否存在（含重複標題 `-1` 規則）。

## What it does not do

不檢查跨檔 fragment 不修改連結。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/markdown_fragment_link_check/workflow.zip` and verify `sha256` matches the catalog (`50c64b4013a76c7f1ee6a084af80b499621e92846a55e0916044d25ae30260e6`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/markdown_fragment_link_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
