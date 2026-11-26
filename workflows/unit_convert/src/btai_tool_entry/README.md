# unit_convert planning draft

Run notes:
- Requires Python 3.10+.
- House building gate: `--input convert.json --output result.json` (or `reject.json`).
- Sample oracle run: `python planning/work/unit_convert/unit_convert.py --sample-build`

Outputs:
- `result.json` on success (`schema`: `unit_convert/1`).
- `reject.json` on invalid input (`ok: false`).

Scope notes:
- Fixed non-currency unit table only (in `unit_convert.py`).
- km → mi uses factor `0.621371192`.
