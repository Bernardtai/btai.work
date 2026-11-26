# action_metadata_inventory — first-version draft (planning only)

Reads an `action.yml` (GitHub Actions manifest) and emits
`action_metadata_inventory.json` following the approach-direction contract.

## Scope

- In scope: process `action.yml` per the approach-direction contract and deliver
  `action_metadata_inventory.json`.
- Out of scope: no network calls, no login, no replacement of Agent authoring or
  decisions.

## Setup

```bash
python -m pip install pyyaml jsonschema
```

## Run

```bash
python main.py path/to/action.yml --out action_metadata_inventory.json
```

## Output

`action_metadata_inventory.json` with keys:

- `inventory_version`, `source`
- `name`, `description`, `author`, `branding`
- `inputs` / `outputs` — each entry has `description`, `required`, `default`,
  `deprecationMessage`
- `runs` — whitelist of runs keys present in the manifest
- `counts` — `inputs`, `outputs`, `required_inputs`

## Language policy

No hardcoded single UI language. Field descriptions, warnings and the markdown
summary follow the language of the `action.yml` content (data language) and the
user's language; a locale value only selects fallback wording.

## Data accuracy

Every number in the output (`counts.*`) is computed from the parsed manifest
with `len()` / `sum()`. No sample or demo values are written into the output.

## Notes

- This is a planning-stage draft; it is not a signed, executable btai-tool.
- No charts are produced, so no ECharts assets are required.
- If an html variant is added later, it must use
  `<link rel="stylesheet" href="https://btai.work/sheet.css">` and
  `<main class="sheet">`; do not embed a full `.sheet` theme or use Bootstrap.
