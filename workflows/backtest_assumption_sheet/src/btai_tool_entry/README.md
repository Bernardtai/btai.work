# backtest_assumption_sheet — planning draft

This folder contains the first-version planning draft for the existing workflow files in `data/work/backtest_assumption_sheet/`.
It updates the existing generator rather than replacing it.

## Setup
- Python 3.11+
- No external packages required.

## Run
python generate_assumption_sheet.py --input backtest_assumptions.json --output-dir out

## Outputs
- On success: assumptions.json, assumption_checklist.html, result.json
- On failure: reject.json only

## Notes
- The HTML report uses the shared stylesheet: https://btai.work/sheet.css
- It does not compute or output backtest performance metrics.
- UI text follows the user language or data language; no single hardcoded UI language.
