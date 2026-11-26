# term_lock_report draft

## Setup
Python 3.10+. No external packages.

## Run
python3 term_lock_report.py --input doc.txt --output-dir .

## Outputs
- `term_report.json`: exact-hit report (`found`, `missing_in_text`, `unexpected_variants`).
- `reject.json` when `doc.txt` is empty or not usable.
- Mirrors sibling `glossary.json` into the output directory when present.

## Rules
- Exact substring matches only. No rewriting.
- Glossary terms default to object keys in `glossary.json` beside `--input`.
