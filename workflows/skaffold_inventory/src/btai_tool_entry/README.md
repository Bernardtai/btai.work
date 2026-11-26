# skaffold_inventory planning draft

This folder contains first-version workflow draft under planning/work/skaffold_inventory/ only.

## Setup
python -m pip install pyyaml

## Run
python workflow.py --input path/to/skaffold.yaml --out-dir .

Outputs: inventory_summary.md (primary md) and skaffold_inventory.json (auxiliary).

## Notes
Language follows --user-language or infers from skaffold.yaml content by CJK code points; fallback en.
No network, no login, no agent replacement.
All numbers and lists derive from parsed input.
