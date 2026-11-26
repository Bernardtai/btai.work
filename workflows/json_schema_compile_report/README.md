# json_schema_compile_report

以 check-jsonschema 檢查單一 JSON Schema 是否符合其 metasc…

## What it does

The agent has one JSON Schema file and needs metaschema compile validation via check-jsonschema.

## What it does not do

不驗證實例檔 不做兩份 schema diff 失敗時不發明 valid=true。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/json_schema_compile_report/workflow.zip` and verify `sha256` matches the catalog (`b7475d2a083fb384dffabde1fbc8f2bd276780faf45ed0c41c27305758f2a5a0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/json_schema_compile_report/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
