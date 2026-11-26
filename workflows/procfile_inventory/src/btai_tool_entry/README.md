# procfile_inventory

## Setup
Python 3.11+.

## Run
python procfile_inventory.py --input /path/to/Procfile --output-dir .

Output: `procfile_inventory.json` (`processes`, `skipped`) or `reject.json` for unusable input.

## Sample build
python procfile_inventory.py --sample-build

## Scope
- Inventory Procfile process types and command text.
- Never starts processes.
- JSON fields are computed from parsing the input; no sample numbers are hardcoded.
