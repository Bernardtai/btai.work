# notestally_source_notes_txt planning draft

Status: planning/work only. Do not advance to building or evaluating.

Existing work update: this README and count_lines.py are enhanced planning drafts, not assumed complete artifacts.

## Run

```bash
python count_lines.py --input source_notes.txt --output-dir .
```

Optional alternate input and output directory:

```bash
python count_lines.py --input path/to/source_notes.txt --output-dir out/
```

## Outputs

- `result.json` on success: `ok`, `source`, `total_lines`, `nonempty_lines`.
- `reject.json` on validation failure: `ok: false` and a clear `error` string; process exits with code 2.

## Scope notes

- Reads exactly one `source_notes.txt` or `--input` file.
- Rejects invalid UTF-8 and embedded NUL bytes before counting.
- Counts total lines with `len(text.splitlines())`.
- Counts nonempty lines with stripped split lines.
- Uses only Python 3.11+ standard library.
- Does not call models, scan directories, aggregate files, summarize content, or use network/databases.

## Language rule

Human-facing run notes follow the user's language. Runtime JSON keys remain canonical English for machine checks; any human-facing explanation of data content follows the language of `source_notes.txt` when present, otherwise the user language.