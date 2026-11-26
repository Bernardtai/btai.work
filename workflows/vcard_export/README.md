# vcard_export

由聯絡人 JSON 產生 .vcf

## What it does

The agent has contacts JSON and needs one .vcf.

## What it does not do

不查人

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `vcf` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/vcard_export/workflow.zip` and verify `sha256` matches the catalog (`8cb909aa48319cc1f0c295903114175bceb537577f93d39de318068583169b1d`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/vcard_export/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
