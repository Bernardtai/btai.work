# latex_cmd_kind draft

## Setup

Python 3.10+ with only the standard library. No third-party packages are required.

## Run

```bash
python main.py --input input.tex --kind cite --output result.json
python main.py --input input.txt --kind usepackage --output-dir out
```

The CLI accepts one `--input` file and one `--kind` value: `usepackage`, `label`, `cite`, or `section`. Use `--output` or `--output-dir` to place `result.json`.

## Output

- `result.json`: machine-readable contract with `workflow_id`, `input`, `kind`, `count`, and `matches`.
- stdout: localized Markdown summary derived from the same computed matches.

## Language

Markdown headings and messages follow the user language (`--lang` or `LANG`) and the input data content. JSON keys remain stable and are not translated.

## Scope

Single TeX/text file only. No directory scanning, no batch mode, no network, no login, and no publishing.
