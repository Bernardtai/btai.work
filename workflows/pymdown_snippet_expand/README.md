# pymdown_snippet_expand

參數 `base_path`；解析 `--8<-- "path"`／區塊格式，遞迴展開（偵測循環…

## What it does

參數 `base_path`；解析 `--8<-- "path"`／區塊格式，遞迴展開（偵測循環）；缺失檔寫入報告。

## What it does not do

不抓取 URL snippet 不執行未信任使用者輸入的遠端下載。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pymdown_snippet_expand/workflow.zip` and verify `sha256` matches the catalog (`76a9a92ca2e6061523243512980e10398b6a4273ccfbefbe042e69bc5c0b2efb`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pymdown_snippet_expand/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
