# ics_component_select planning draft

## Scope
- Read one iCalendar file.
- Select VEVENT, VTODO, or VJOURNAL by --component.
- Emit result.json with UID, start, end, summary.
- Also emit a Markdown summary for human review.
- Do not read multiple files, batch, login, or publish.

## Setup
python -m venv .venv
. .venv/bin/activate
pip install icalendar

## Run
python ics_component_select.py --input input.ics --component VEVENT --output result.json
or
python ics_component_select.py --input input.ics --component VTODO --output-dir out/

## Output
- result.json: auxiliary contract JSON.
- result.md: primary Markdown summary.
Language follows input data language and user language; no hardcoded UI language.
