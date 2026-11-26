# form_payload_check

依 approach-direction 契約處理 forms.json 並交付 form_er…

## What it does

The agent needs workflow form_payload_check.

## What it does not do

不連線 不登入 不取代 Agent 撰寫或決策。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/form_payload_check/workflow.zip` and verify `sha256` matches the catalog (`09a00565bbe476d62d6d63583fc05a13f97c74e113d4e70c0396137661166f81`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/form_payload_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
