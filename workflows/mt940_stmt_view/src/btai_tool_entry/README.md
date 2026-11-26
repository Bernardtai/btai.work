# mt940_stmt_view

Single MT940 viewer. Reads one `.txt`/`.mt940` file and writes `result.json` for `--view balances` or `--view entries`.

## Setup
No external packages. Python 3.8+.

## Run
```bash
python mt940_stmt_view.py --input statement.txt --view balances --output result.json
python mt940_stmt_view.py --input statement.txt --view entries --output-dir out
```

## Output
`result.json` contains either `balances` or `entries` depending on `--view`.
Language policy: field names stay stable contract names; any human-readable messages follow the data content language and the user language.
