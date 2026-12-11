# crontab_field - planning draft

This draft updates the existing `data/work/crontab_field/extract_crontab_field.py` rather than replacing it wholesale.

## Setup
Requires Python 3.11+.
No third-party runtime dependencies.

## Run
```bash
python extract_crontab_field.py --field minute --input-dir . --crontab-name crontab --output-dir .
python extract_crontab_field.py --field dow --crontab /path/to/crontab --output-dir out
```

## Outputs
- `result.json` on success: schema, ok, field, value, entry_index.
- `reject.json` on failure: schema, ok:false, error.
- No partial success file; stale counterpart is removed.

## Parsing rules
- Reads exactly one crontab file.
- Skips blank lines and lines whose first non-whitespace char is `#`.
- Counts non-comment non-empty candidate lines with 0-based `entry_index`.
- First candidate with at least six whitespace-separated tokens is valid.
- `value` is the raw token at the mapped field index: minute=0, hour=1, dom=2, month=3, dow=4.
- Deterministic local text processing only; no network, credentials, or LLM.
