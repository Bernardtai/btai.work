# id_checksum planning draft

This folder is a first-version planning draft only. Do not deploy packages or advance to building/evaluating from here.

## Setup

- Python 3.10+
- No third-party packages.

## Run

```bash
python main.py --input check.json --outdir out
```

Outputs:
- `out/checksum_report.json`
- `out/checksum_report.md`

## Input

`check.json` may be a single object or an array. Each item must contain `kind` (`iban` or `isbn`) and string `value`.

## Notes

- Only IBAN and ISBN-13 are in scope; any other kind is out of scope.
- Report labels and warnings follow user language and data content language, not a hard-coded UI language.
- All computed fields (`normalized`, `valid`, `reason`, `checksum`) come from the validation functions, not sample values.
