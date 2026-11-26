# security_txt_emit

依 JSON 寫出 security.txt 純文字

## What it does

The agent has security contact JSON and needs security.txt.

## What it does not do

不簽 PGP 不部署 不抓 Canonical。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `txt` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/security_txt_emit/workflow.zip` and verify `sha256` matches the catalog (`1a369389c9e54ec0fad218f6e1687ef6e46cab1479eb27663b2a3669e368f107`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/security_txt_emit/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
