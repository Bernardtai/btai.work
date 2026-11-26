# open_amount_aging planning draft

First-version local transformer for input.json -> aging_report.json (auxiliary) and aging_report.md (primary planning output).

## Setup
- Python 3.11+
- No third-party packages required for the first draft.

## Run
python open_amount_aging.py --input input.json --output aging_report.json

Sample build (testing.md oracles):
python open_amount_aging.py --sample-build --repo-root /path/to/repo

## Input expectations
- input.json: `schema` must be `open_amount_aging/1` for valid requests.
- Invalid schema writes `reject.json` with `ok: false` and an `error` message.

## Notes
- This is planning/work draft only; do not treat as signed btai-tool.
- Language is resolved from report_language/locale, then inferred from data content.
- All report numbers come from computed open_amount, days_past_due, bucket, and totals.
