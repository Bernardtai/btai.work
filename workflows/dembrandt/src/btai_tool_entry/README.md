# dembrandt planning draft

## Run
```bash
python workflow.py --input capture.json --output result.json
```
Optional localized messages:
```bash
python workflow.py --input capture.json --output result.json --lang zh-TW
```

## What it does
- Reads one local JSON capture supplied with --input.
- Validates required dembrandt identity fields: tool (dembrandt), url, version, capturedAt (ISO-8601).
- Recursively sorts object keys lexicographically.
- Preserves colors[].value and summary.primaryColor hex strings as given (no case folding).
- Preserves array order unless a documented stable sort is added later.
- Writes result.json with ok true on success.
- Writes reject.json with ok false and error on invalid JSON, non-object root, missing required fields, or non-dembrandt payloads.

## Language policy
Canonical JSON keys are stable schema identifiers. User-facing error text is selected by --lang when provided, otherwise by input language or locale, otherwise by a data-content heuristic (CJK text -> zh, fallback en). Input data values are preserved.

## Scope
No network access. Single input file only. Does not read a sibling result file. Does not rewrite the workflow.

## Notes
First planning draft; implementation is Python 3.10+ standard library only.
