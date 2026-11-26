# openpgp_pubkey_inspect (planning draft)

This is a planning-only first draft. Do not treat it as a signed btai-tool.

## Setup
- Python 3.10+
- Install PGPy: `python -m pip install pgpy`

## Run
`python inspect_openpgp.py --input key.asc --output-dir .`

House building gate: `python inspect_openpgp.py --sample-build`

## Notes
- Local only. No network, no login.
- The Markdown summary is the primary human-readable output.
- pgp_report.json is the auxiliary JSON report required by the workflow.
- Language policy: labels and warnings follow the user language when provided; otherwise infer from key.asc user IDs and data content.
