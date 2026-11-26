# pbxproj_inventory — first draft

## Run

```bash
python3 pbxproj_inventory.py --input /path/to/project.pbxproj --output ./out/pbxproj_inventory.json
```

Sample gate (testing.md oracles):

```bash
python3 pbxproj_inventory.py --sample-build
```

## Setup

Python 3.11+ only; no network access is used.

## Scope

Processes a local `project.pbxproj` and emits inventory JSON plus a markdown report. It does not connect, log in, or replace Agent writing/decision.
