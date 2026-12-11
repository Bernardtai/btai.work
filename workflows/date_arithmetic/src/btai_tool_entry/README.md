# date_arithmetic workflow draft

## Scope
- In scope: 日期時間加算與模糊標記；交付 result.json。
- Out of scope: 不猜時區。

## Run
```bash
cd planning/work/date_arithmetic
python date_arithmetic.py --input request.json --output result.json
```

Sample build (house gate + oracle diff):
```bash
uv run --project packages/btai-core python planning/work/date_arithmetic/date_arithmetic.py --sample-build
```

## Input
`request.json` requires `datetime` and `add` (single unit object, e.g. `{"days": 2}`). Legacy `addend` + `unit` is also accepted. Optional `timezone` for IANA resolution and DST overlap checks.

## Output
`result.json` with `schema` `date_arithmetic/1`, `result` (ISO datetime), and `ambiguous`.

## Ambiguous rule
If `timezone` is missing, do not guess. Mark `ambiguous=true` with reason `missing_timezone`. If DST overlap is detected via zoneinfo fold offsets, mark `ambiguous=true` with reason `dst_overlap`.

## Language policy
Output text follows `request.language` and the language of the data content; do not hardcode a single UI language.
