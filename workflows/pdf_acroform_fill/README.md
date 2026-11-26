# pdf_acroform_fill

以 pypdf 依 values.json 填寫 AcroForm 並輸出 filled.pdf…

## What it does

The agent has form.pdf and values.json and needs pypdf to write filled.pdf plus fill_report.json.

## What it does not do

不猜缺值 不簽章 不填 XFA 不送出 HTTP。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `pdf+json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pdf_acroform_fill/workflow.zip` and verify `sha256` matches the catalog (`bbe645a363f56931fc0bd8dfc1acac12b07ef20cd28b7ef8ee173218f0b0499a`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pdf_acroform_fill/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
