# caddyfile_to_json draft

Planning-stage first draft. Do not advance to building/evaluating yet.

## Setup
- Caddy v2+ on `PATH`, or the tool downloads a Linux binary into `vendor/caddy` on first run.
- Python 3.9+ standard library only.

## Run
python main.py --input /path/to/Caddyfile --output-dir /path/to/out

## Outputs
- caddy.json on success.
- reject.json on failure with fields ok=false and error string.

## Notes
- Preserves Caddyfile bytes as input to caddy adapt.
- Does not start Caddy, fetch certs, or perform network I/O beyond local caddy adapt.
- Wrapper messages should follow user language and input data language; Caddy stderr is preserved in error.
