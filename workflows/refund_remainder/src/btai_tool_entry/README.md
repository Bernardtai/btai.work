# refund_remainder — first-version draft

This planning-stage draft lives under `planning/work/refund_remainder/`.
It implements the requested scope: process `input.json` according to the approach-direction contract and deliver `refund_remainder.json`.

## Setup
- Python 3.10+.
- No network access, no login, no external services.
- No third-party package is required for the first draft.

## Run
```bash
python refund_remainder.py --input input.json --output-dir .
```

## Sample build (testing.md)
```bash
python refund_remainder.py --sample-build
```

## Outputs
- `refund_remainder.json` — auxiliary machine result, computed from this run's input.
- `refund_remainder.md` — primary human-readable markdown summary (planned in full scope).

## Language policy
Labels and warnings are selected from the payload `language` field, then `LANG`, then the data content language. Do not assume a single UI language.

## Scope reminders
- Will process `input.json` and deliver `refund_remainder.json`.
- Will not connect, log in, or replace Agent writing/decisions.