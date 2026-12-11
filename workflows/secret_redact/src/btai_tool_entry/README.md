# secret_redact planning draft

Scope: fixed-pattern secret redaction only. Does not guess unknown secrets.

## Setup

Python 3.11+; no third-party packages are required.

## Run

```bash
python secret_redact.py --input leak.txt --output-dir out --language zh
```

Outputs:

- `out/redacted.txt`
- `out/redact_report.json` (auxiliary JSON report)

## Language policy

Report messages and warnings use `--language` when provided; otherwise they are detected from the data content language (CJK ratio for `zh`, else `en`). No single UI language is hardcoded.

## Provenance

Counts are computed by `re.findall` on the original input before replacement. `redacted.txt` is the original text with fixed-pattern matches replaced by `[REDACTED:<pattern>]`.

## Scope guard

Only fixed patterns from the BTAI pattern table are applied. Unknown secrets are not guessed.
