# udev_match_key planning draft

Update the existing files in `data/work/udev_match_key/`; do not assume they are complete.

## Scope
- One udev rules file only.
- Exact match-key parameter, including braces such as `ATTR{serial}`.
- Emit `result.json`; no network or udevadm.

## Run
python udev_match_key.py --rules-file path/to/file.rules --match-key 'ATTR{serial}' --output result.json

## Setup
Python 3 standard library only. Read input as UTF-8.

## Output
`result.json` is machine-checkable:
- success: `{"ok": true, "match_key": "...", "values": [...]}`
- failure: `{"ok": false, "error": "..."}`

Language rule: field names stay stable; user-facing errors follow user language and data content language.

## Files
- `udev_match_key.py`
- `result.schema.json`
