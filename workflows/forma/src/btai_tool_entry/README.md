# Forma headless build capture normalizer (planning draft)

Offline CLI that normalizes a captured Forma-3D headless build run into canonical `result.json`.

## Run
python planning/work/forma/forma_normalize.py --capture-dir /path/to/capture --output result.json --pretty

## Inputs
- `--capture-dir` required: capture root directory or single `.markdown` capture file.
- `--output` optional: output JSON path.
- `--strict` optional: fail on unknown top-level vendor JSON keys.
- `--pretty` optional: indent JSON.
- `--language` optional: user language hint; output language also follows data content language.

## Scope
- In scope: normalize a captured Forma-3D headless build run into canonical JSON; deliver `result.json`.
- Out of scope: network access, multiple files, an agent rewriting the workflow, reading a sibling result file.

## Setup
No third-party packages. Python 3.10+ standard library only.
