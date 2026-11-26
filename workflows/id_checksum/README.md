# id_checksum

IBAN/ISBN 正規化與檢查碼

## What it does

The agent has strings with kind iban or isbn for normalized pass/fail.

## What it does not do

非 iban/isbn

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/id_checksum/workflow.zip` and verify `sha256` matches the catalog (`125d8fe47446f9f608c900fddff497af9030bf2a229081d9cd9db26adb8cb54c`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/id_checksum/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
