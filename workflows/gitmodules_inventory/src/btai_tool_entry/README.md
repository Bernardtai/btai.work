# gitmodules_inventory workflow draft

## Setup
- Python 3.8+
- No external packages.

## Run
```bash
python gitmodules_inventory.py --input /path/to/.gitmodules --output gitmodules_inventory.json
python gitmodules_inventory.py --sample-build
```

## Outputs
- gitmodules_inventory.json (machine-readable submodule inventory)
- reject.json when input is empty or not usable

## Scope notes
- Local-only transformation.
- No network, no login, no agent decision replacement.
- Language labels follow user language and data content language; no single hardcoded UI language.
