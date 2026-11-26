# conventional_commit_check draft

Planning-only draft for the household workflow. It checks one commit message against a Conventional Commits 1.0 grammar subset and does not rewrite the message.

## Setup

- Python 3.11 or later.
- No third-party runtime packages.

## Run

python check_commit.py --input message.txt --output-dir .

Outputs:

- `commit_check.json`: `schema`, `ok`, and `errors` for grammar check.
- `reject.json`: when the input file is empty or not usable.

## Notes

- The grammar profile is the header regex type(scope)!: subject. The first non-empty line is checked; body and footer are out of scope for this subset.
- Language selection: --lang auto, then CJK detection in the message, then LANG environment. Reports and labels follow that rule; no single UI language is hard-coded.
- The workflow never rewrites the input message. The original message is echoed only for inspection.
