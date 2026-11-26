# file_fingerprint planning draft

## Setup

Python 3.8+. No external packages required.

## Run

```bash
python fingerprint.py --input /path/to/file --output_dir /path/to/out --magic_read_bytes 16
```

## Output

Primary Markdown report is printed to stdout. Auxiliary `fingerprint.json` is written to `output_dir`.
Schema: `file_fingerprint/1`.

## Language policy

Human-readable text follows the user language and the language of the data content; no single UI language is hardcoded.

## Scope

Single local file only. Does not open archives, parse content, batch directories, or modify files.
