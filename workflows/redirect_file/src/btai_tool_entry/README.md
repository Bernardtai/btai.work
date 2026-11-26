# redirect_file workflow (planning draft)

## Scope
- 由 CSV/JSON 產生 redirects 設定檔。
- 交付 redirects.txt

Out of scope:
- 不套用 redirect

## Setup
Python 3.10+ only; no third-party packages required.

## Run
python redirect_file.py --input routes.csv --format nginx --output redirects.txt
python redirect_file.py --input routes.json --format cloudflare --status 301,302 --output redirects.txt

## Input
CSV or JSON array/object with from/to/status. Aliases: source/src/old, target/dst/new, code/type. Optional --column-map JSON.

## Formats
- nginx: rewrite ^from$ to permanent;
- cloudflare: from to status
- apache_map: from to

## Language policy
Messages and field labels follow user language and input data content language; no hard-coded single UI language. Format keywords remain literal.

## Output provenance
redirects.txt lines are computed by read_routes -> normalize_rows -> filter_rows -> render_redirects -> write_output. verify_output re-reads and counts lines.
