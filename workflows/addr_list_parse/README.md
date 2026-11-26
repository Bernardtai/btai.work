# addr_list_parse

拆解 RFC 5322 地址字串為結構化 JSON

## What it does

The agent has a header-style address list and needs parsed addr-spec JSON.

## What it does not do

不查 MX 不驗證網域可收信。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/addr_list_parse/workflow.zip` and verify `sha256` matches the catalog (`9a0384c0c98e904f2ffaf8319ba37dde9779179b02fed0455d56b1685cebb60a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/addr_list_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
