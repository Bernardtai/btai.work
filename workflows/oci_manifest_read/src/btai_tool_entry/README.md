# oci_manifest_read — first-version draft (planning only)

## What this draft does
Reads a local `manifest.json` and writes `oci_manifest_report.json` or `reject.json` (invalid approach-contract input).

No network, no login, no agent decision replacement.

## Setup
- Python 3.10+
- Standard library only

## Run
```bash
python3 oci_manifest_read.py --input /path/to/manifest.json --output ./out/oci_manifest_report.json
python3 oci_manifest_read.py --sample-build --repo-root /path/to/AI-BTAI
```

## Output provenance
- `source.sha256` / `source.size_bytes`: raw input bytes
- `document.*`: top-level `schemaVersion` / `mediaType` and detected document shape
- `config`, `layers`, `manifests`, `annotations`: parsed input sections
- `validation.*`: schema, digest, and size checks computed at run time

## Scope
In scope: process manifest.json per approach-direction contract and deliver oci_manifest_report.json.
Out of scope: no network, no login, no agent writing/decision replacement.
