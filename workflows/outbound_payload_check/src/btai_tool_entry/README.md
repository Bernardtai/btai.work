# outbound_payload_check (planning draft)

## Scope
Local-only processing of draft.json against an approach-direction contract and delivery of violations.json. No network, no login, no replacement of Agent authoring or decisions.

## Setup
- Python 3.10+
- Baseline uses only the standard library. Optional jsonschema validation can be added when the contract shape is finalized.

## Run
python outbound_payload_check.py --input /path/to/draft.json --output ./out/violations.json

House building sample:
python outbound_payload_check.py --sample-build

## Outputs
- violations.json: machine-readable violation payload (valid input).
- reject.json: `ok: false` with a clear `error` when input is invalid.

## Language policy
Messages follow the explicit --locale when provided; otherwise the script infers zh or en from the dominant script of draft.json string content. Stable field names remain English; human-readable messages and summary text are localized.

## Provenance
violation_count is len(violations); severity counts are grouped from the same violation records; summary.md rows are rendered from those records. No sample numbers are hardcoded.

## Notes
This is a planning-stage scaffold under planning/work/outbound_payload_check/. It does not deploy packages, themes, or advance to building/evaluating.
