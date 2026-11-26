# just_recipe_inventory

Run:

```bash
python just_recipe_inventory.py --input justfile --output just_recipe_inventory.json
python just_recipe_inventory.py --sample-build
```

Setup: Python 3.11+; no third-party packages. The script reads a justfile and writes `just_recipe_inventory.json`, or `reject.json` when input is empty or not usable.

The workflow does not connect to the network, does not log in, and does not make Agent-like decisions. Report labels follow `--lang` when supplied, otherwise fall back to the language of the data content. All counts and table rows are computed from the parsed justfile.
