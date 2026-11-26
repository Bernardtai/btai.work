# oembed_emit (planning draft)

Local deterministic workflow for oembed_src.json -> oembed.json.

## Run

```bash
python3 emit_oembed.py --input /path/to/oembed_src.json --output /path/to/oembed.json
python3 emit_oembed.py --sample-build
```

## Setup

- Python 3.9+
- No third-party packages
- No network or login

## Scope

- Reads oembed_src.json.
- Validates approach-direction contract fields locally.
- Derives oembed.json fields only from input data or documented defaults.
- Writes reject.json with `ok: false` when schema validation fails (exit 0).
- Does not connect to a network, does not log in, and does not replace Agent writing or decisions.
