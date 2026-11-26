# pdf_acroform_fill (planning draft)

This folder contains a first-version planning draft for the `pdf_acroform_fill` workflow.
Do not deploy or evaluate from here.

## Scope
- Fill AcroForm from `values.json` with pypdf.
- Output `filled.pdf` and `fill_report.json`.
- Markdown report starts with `## 來源與致謝` and links to https://github.com/py-pdf/pypdf.
- Do not guess missing values, sign, fill XFA, or send HTTP.

## Setup
```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

## Run
```bash
python pdf_acroform_fill.py form.pdf --output-dir out
# or explicitly:
python pdf_acroform_fill.py --input form.pdf --values values.json --output-dir out
```

Sibling `values.json` next to `form.pdf` is used when `--values` is omitted.

## Outputs
- `out/filled.pdf`
- `out/fill_report.json` with `filled`, `missing`, `unknown`
- `out/report.md` with the source acknowledgement at the top

## Language
Report headings and explanations should follow the user language and the language of the data content. JSON keys remain English identifiers. The draft uses English headings by default and can be extended with a language hint.
