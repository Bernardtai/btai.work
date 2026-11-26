# dependency_sbom

由 lock/requirements 產 CycloneDX-like JSON

## What it does

The agent has one lockfile or requirements.txt and needs CycloneDX-like JSON from file data only.

## What it does not do

不查 registry

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/dependency_sbom/workflow.zip` and verify `sha256` matches the catalog (`aab20adb1f3819afded24af512724032e1ae418284dbf2cbbbce1537668e0832`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/dependency_sbom/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
