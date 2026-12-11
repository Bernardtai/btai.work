# nginx_to_json — planning draft

## Setup
- Python 3.11+
- `python -m venv .venv`
- `source .venv/bin/activate`
- `pip install crossplane`

## Run
`python nginx_to_json.py /path/to/nginx.conf --output-dir out`

## Outputs
- Success: `nginx.json` with `schema`, `ok: true`, crossplane `status`, `errors`, and top-level `parsed` directive tree.
- Failure: `reject.json` with `ok: false` and `error` (`nginx.conf parse failed: …`).

## Scope notes
- Reads exactly one local nginx configuration file.
- Does not start, reload, or validate a live nginx daemon.
- Does not merge includes or batch directories.
- Error summaries can follow `--language` and the input data language; raw crossplane messages are preserved.
