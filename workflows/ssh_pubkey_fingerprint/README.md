# ssh_pubkey_fingerprint

計算 SSH 公鑰 SHA256 指紋

## What it does

The agent has one OpenSSH public key and needs SHA256 fingerprint.

## What it does not do

不產私鑰

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/ssh_pubkey_fingerprint/workflow.zip` and verify `sha256` matches the catalog (`0aaa303a2e0c654dd189d56fddc22cf9a94761c00ad49c0da865d54020dd4ddf`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/ssh_pubkey_fingerprint/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
