# pdf_acroform_inventory draft (planning stage)

This directory contains the first-version planning draft only. Do not advance to building or evaluating from here.

## Run

```bash
python pdf_acroform_inventory.py --pdf /path/to/one.pdf --output-dir out
```

Optional:

```bash
python pdf_acroform_inventory.py --pdf ./form.pdf --output-dir out --language zh-TW --max-file-size-bytes 50000000
```

## Outputs

- `fields.json` — stable ordered field inventory with `ok: true`, `pdf_path`, `has_acroform`, `field_count`, and `fields[]`.
- `field_summary.json` — aggregate counts derived only from `fields.json` records.
- `reject.json` — written instead when validation or PDF loading fails, with `ok: false` and `error`.

## Dependencies

- Python 3
- `pypdf`

## Language rule

Report labels, warnings, and summary text should follow the user language when provided, otherwise follow the language of the PDF metadata and extracted field text. Stable JSON keys remain English identifiers.
