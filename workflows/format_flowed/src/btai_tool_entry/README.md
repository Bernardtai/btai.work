# format_flowed draft

Local-only draft for planning phase. No network/login.

## Setup
- Python 3.10+
- No third-party dependency required for draft.

## Run
`python3 format_flowed.py --input /path/to/body.txt --output-dir out`

Optional: `--mode unwrap|wrap`, `--width 78` (wrap mode)

## Outputs
- `out/flowed_report.json`
- `out/out.txt` (unwrapped or wrapped plain text)
- `out/reject.json` on invalid input

## Notes
Language labels use data content language and optional user language hint.
Warnings are computed from input checks.
