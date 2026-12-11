# gettext_po_flag

Lists every gettext PO catalog entry that carries a specific translator flag from one local `.po` file.

## Setup

No external dependencies. Requires Python 3.8+.

## Run

```bash
python main.py --input path/to/file.po --flag fuzzy --output-dir out
python main.py --sample-build --repo-root /path/to/repo   # run testing.md cases
```

- `--input` (required): path to a single GNU gettext PO file.
- `--flag` (optional when the input path is under a sample case dir or documented in `testing.md`): flag token to match in `#,` lines (case-sensitive, e.g. `fuzzy`).
- `--output-dir` (optional): directory for output; defaults to current directory.

## Output

- On success: `result.json` with `{ "ok": true, "flag": "...", "count": N, "entries": [...] }`.
- On failure: `reject.json` with `{ "ok": false, "error": "..." }`.

Each entry contains `msgid`, `msgstr`, `references` (from `#:` lines), and `flags` (from `#,` lines).

## Scope

- Reads exactly one PO file per invocation.
- Does not scan directories, compile messages, call network services, or mutate the input file.
- Field values (`msgid`, `msgstr`) are copied verbatim from the PO file; wrapper keys are English.
