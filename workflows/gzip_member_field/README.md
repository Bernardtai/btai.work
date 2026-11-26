# gzip_member_field

Read the named field from one gzip member header

## What it does

The agent needs workflow gzip_member_field: Read the named field from one gzip member header.

## What it does not do

multiple files network access an agent rewriting the workflow

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gzip_member_field/workflow.zip` and verify `sha256` matches the catalog (`2db509b9dd743cf5bb748d5d8b3edf0ec6b5662ddaefdc3e20482a3d067befbf`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gzip_member_field/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
