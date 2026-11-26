# package_chargeable_weight — first-version draft

This planning-stage draft lives under `planning/work/package_chargeable_weight/`.
It implements only the requested scope: process `input.json` according to the approach-direction contract and deliver `chargeable_weight.json` (plus a markdown summary as the primary `md` output in this planning response).

## Setup
- Python 3.10+.
- No network access, no login, no external services.
- No third-party package is required for the first draft.

## Run
```bash
python package_chargeable_weight.py --input input.json --output-dir .
```

## Sample build (testing.md)
```bash
python package_chargeable_weight.py --sample-build
```

## Outputs
- `chargeable_weight.json` — auxiliary machine result, computed from this run's input.
- `chargeable_weight_report.md` — primary human-readable markdown summary.

## Language policy
Labels and warnings are selected from the payload `language` field, then `LANG`, then the data content language. Do not assume a single UI language.

## Field provenance
- `actual_weight`: `input.json.packages[].actual_weight * quantity`
- `volumetric_weight`: `length * width * height / dimensional_divisor * quantity`
- `chargeable_weight`: `max(actual_weight, volumetric_weight)` or the mode-specific rule from `approach_direction`
- `total_chargeable_weight`: sum of package `chargeable_weight`

## Scope reminders
- Will process `input.json` and deliver `chargeable_weight.json`.
- Will not connect, log in, or replace Agent writing/decisions.
