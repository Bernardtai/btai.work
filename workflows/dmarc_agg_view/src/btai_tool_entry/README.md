# dmarc_agg_view planning draft

## Run

```bash
python3 dmarc_agg_view.py --input input.xml --view sources --output result.json
```

Or write into a directory:

```bash
python3 dmarc_agg_view.py --input input.xml --view dispositions --output-dir out
```

## Setup

No external dependencies. Python 3.9+.

## Scope

Reads one DMARC aggregate XML/TXT file. Does not scan directories or process batches. Does not connect to network. Does not change content judgment.

## Output

Writes `result.json` with `view`, `input`, `record_count`, and `counts`. View definitions:

- `sources`: group records by `row/source_ip`.
- `dispositions`: group records by `row/policy_evaluated/disposition`.
- `dkim`: count `auth_results/dkim/result` occurrences.

## Language

README text and future report labels should follow the user language and data content language. No hardcoded single UI language.
