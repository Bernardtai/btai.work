# hosts_name_map (planning draft)

Single-file local transform: read one hosts-style text file and emit a JSON name map grouped by IP address family (IPv4 vs IPv6).

## Status
Planning/work draft under `planning/work/hosts_name_map/`. Not production.

## Setup
- Python 3.11+
- No external dependencies.

## Run
```bash
python hosts_name_map.py --input /path/to/hosts --output-dir ./out
```

Options:
- `--input` (required): path to one hosts file.
- `--output-dir` (default: cwd): directory for `result.json` or `reject.json`.
- `--canonicalize-names` / `--no-canonicalize-names` (default: canonicalize): lowercase hostname keys.
- `--dedupe-addresses` / `--no-dedupe-addresses` (default: dedupe): merge duplicate address entries per name.

## Output
Success: `result.json` with `ok: true`, `schema: hosts_name_map/v1`, `line_count`, `counts.ipv4`, `counts.ipv6`, and `ipv4`/`ipv6` maps from hostname to sorted de-duplicated address lists.

Failure: `reject.json` with `ok: false` and `error`; no `result.json` is written and the process exits non-zero.

## Rejection rules (fail closed)
- File empty or only comments/blank lines.
- Any non-comment row lacks a parsable IPv4/IPv6 address in the first column.
- Address column present but zero hostname tokens remain after parsing.

## Language policy
Human-readable messages and any markdown summary follow the user's language hint when supplied; otherwise they follow the dominant language detected from input comments, hostnames, and filename. No single UI language is hardcoded.

## Provenance
- `line_count`: number of raw lines read from the input file.
- `counts.ipv4` / `counts.ipv6`: number of hostname keys in each family map.
- `ipv4` / `ipv6`: built from parsed non-comment rows; address tokens are classified with `ipaddress`; hostname tokens are used literally (optionally lowercased); addresses are sorted and de-duplicated when enabled.
- `reject.json.error`: first structural validation failure.
