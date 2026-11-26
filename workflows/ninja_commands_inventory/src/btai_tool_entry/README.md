# ninja_commands_inventory planning draft

This draft is planning only and does not deploy packages or themes.

## Run

python3 ninja_commands_inventory.py --input build.ninja --output ninja_commands_inventory.json

## Notes

- No network access.
- Input is build.ninja.
- Output is ninja_commands_inventory.json.
- The parser collects variables, rules, build edges, defaults, pools, and expanded commands.
- Language of human-readable warnings follows source data and user language; JSON keys stay stable.
