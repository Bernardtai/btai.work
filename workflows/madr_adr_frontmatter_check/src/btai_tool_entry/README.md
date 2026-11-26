# madr_adr_frontmatter_check

## Run

```bash
python3 data/work/madr_adr_frontmatter_check/madr_adr_frontmatter_check.py \
  --input path/to/adr.md --output-dir out
```

## Outputs

- `file_list.json`: front matter keys and check result (`schema`, `workflow`, `frontmatter_keys`, `frontmatter_error`, `ok`).
- `adr.md`: pass-through copy of the input ADR when processing markdown.
- `reject.json`: on invalid `schema` in JSON input (negative sample).

## Notes

- Delegates report body to `document_organize` (`specialized._run_madr_adr_frontmatter_check`).
- Building samples may pass oracle `file_list.json` as `--input`; the script resolves co-located `adr.md`.
