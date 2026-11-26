# markdown_table planning draft

First-version draft only. No deployment, no building/evaluating.

## Scope
- Convert one GFM markdown pipe table or one CSV between csv and markdown.
- Default `to=csv`; markdown input takes only the first pipe table.
- Does not do column type/statistical profiling, multi-table merge, or edits outside the table.

## Run
Requires Python 3.10+ and only the standard library.

```bash
python markdown_table.py input.md --to csv
python markdown_table.py input.csv --to markdown
python markdown_table.py input.md --to markdown --output-dir out
```

## Outputs
- `table.csv` when `--to csv`
- `table.md` when `--to markdown`

## Notes
- Preserve source cell text; escape table-breaking pipes in markdown output.
- Language of any future messages should follow user language and data content language.
