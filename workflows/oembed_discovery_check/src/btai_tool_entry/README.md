# oembed_discovery_check

Local planning-stage draft for workflow `oembed_discovery_check`.

## Scope
- Input: `page.html`
- Primary output: `oembed_link_report.md`
- Auxiliary output: `oembed_link_report.json`
- No network, no login, no Agent replacement.

## Run
```bash
python3 main.py --input page.html --output-dir output
python3 main.py --sample-build
```
`--sample-build` runs `testing.md` cases against `planning/ideas/workflows/oembed_discovery_check/sample/`.

## Notes
- Parses `<link>` tags with type `application/json+oembed` or `text/xml+oembed`.
- All counts and table rows come from local parsing of `page.html`.
- This is planning-stage code only; do not deploy or advance to building/evaluating.
