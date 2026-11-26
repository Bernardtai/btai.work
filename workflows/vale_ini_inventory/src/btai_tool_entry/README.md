# vale_ini_inventory planning draft

Planning-only first version. Update the existing `vale_ini_inventory.py` incrementally; do not treat old outputs as complete.

## Setup
- Python 3.11+
- No network access required.
- No Vale execution; this workflow only reads `.vale.ini`.

## Run
`python3 planning/work/vale_ini_inventory/vale_ini_inventory.py <input> --output-dir <output_dir>`

## Outputs
- `vale_ini.json` — auxiliary structured inventory contract.
- `vale_ini_summary.md` — primary human-readable Markdown summary.

## Scope
- Parses `StylesPath`, `Packages`, and section `BasedOnStyles` from `.vale.ini`.
- Does not run prose lint and does not modify `.vale.ini`.
