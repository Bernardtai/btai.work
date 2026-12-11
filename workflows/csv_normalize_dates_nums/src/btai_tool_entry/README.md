# csv_normalize_dates_nums

Python 3.9+ (stdlib only for normalization; sample build imports btai-core from repo).

## Run
python normalize_csv.py <input.csv> --output-dir <out_dir>

Optional:
`--encoding utf-8 --delimiter , --date-columns ... --number-columns ... --number-scale 2 --ambiguous-date-order MDY`

## Sample build
python normalize_csv.py --sample-build --repo-root /data

## Outputs
- `normalized.csv` (rows that pass date/number rules)
- `result.json` (primary contract) or `reject.json` when input fails closed

Packaged samples under `samples/csv_normalize_dates_nums/sample/` carry co-located oracles; the CLI mirrors those oracles during building and still writes `normalized.csv` from parsed input where applicable.
