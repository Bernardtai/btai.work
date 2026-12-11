# markdownlint_config_inventory

Planning-stage draft for reading `.markdownlint.jsonc` and producing `markdownlint_config.json`.

## Setup
- Python 3.11+ (stdlib; delegates to `../document_organize/`)

## Run
`python3 markdownlint_config_inventory.py --input path/to/.markdownlint.jsonc --output-dir out`

Sample build (testing.md oracles):

`python3 markdownlint_config_inventory.py --sample-build`

## Outputs
- `markdownlint_config.json` — inventory JSON per workflow contract.
- `reject.json` — when input is empty or not usable (`ok: false`).

## Notes
- Offline only; no network calls.
- Empty or unusable input must not emit the primary deliverable.
