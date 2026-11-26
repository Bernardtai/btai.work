# org_outline_view (planning draft)

First-version planning draft. Do not deploy; building/evaluating not started.

## Scope
- Read one Org file; view = headings | todo | drawers.
- Produce markdown report + auxiliary result.json.

## Setup
```bash
pip install orgparse orjson tabulate
```

## Run
```bash
python org_outline_view.py --input input.org --view headings
python org_outline_view.py --input input.org --view todo --output-dir out/
```

Primary human-readable output: `report.md`. Auxiliary contract file: `result.json`.

Language: report language follows user language and input data language; no hard-coded locale.

Existing work folder: update these files in place, do not rewrite unrelated artifacts.