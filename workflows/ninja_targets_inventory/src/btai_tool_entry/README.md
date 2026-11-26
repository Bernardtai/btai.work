# ninja_targets_inventory draft

Planning-stage draft. No network, no login.

## Setup

Python 3.10+ only. No third-party packages are required.

## Run

```bash
python3 ninja_inventory.py /path/to/build.ninja --output-dir ./out
```

## Output

JSON inventory with source_file, rules, targets, build_edges, includes, defaults, variables, rule_variables, and counts. Field values are computed from build.ninja. Human-readable notes follow the user language and the data content language; JSON keys remain stable identifiers.
