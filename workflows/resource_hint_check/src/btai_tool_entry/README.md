# resource_hint_check — planning draft

## Setup

- Python 3.10+.
- No network access, no login, no external package install required.

## Run

```bash
python resource_hint_check.py --input page.html --output resource_hint_report.json
```

## Language

Messages follow the user language hint (--language) or the page html lang attribute. Do not hardcode a single UI language.

## Scope

Planning only. This draft reads local page.html and writes resource_hint_report.json. It does not connect, login, or replace Agent decisions.