# pe_data_rva

Read the RVA and size of the data directory named by the parameter in one PE file

## What it does

The agent needs workflow pe_data_rva: Read the RVA and size of the data directory named by the parameter in one PE file.

## What it does not do

multiple files network access an agent rewriting the workflow

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/pe_data_rva/workflow.zip` and verify `sha256` matches the catalog (`2da4e732b3eda388c26ee26aa09f9451b45ab30f0885710f40dd173ae4ddd8c2`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/pe_data_rva/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
