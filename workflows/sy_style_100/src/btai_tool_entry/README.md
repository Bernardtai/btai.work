# sy_style_100 draft

First-version deterministic CLI transform for code_driven_render_style_cli_v1 captures.

## Setup
No third-party packages. Python 3.10+ recommended.

## Run
python sy_style_100.py --input verification_capture.json --output-dir out

## Input
JSON object with capture_format, recorded_at, command.argv, command.exit_code, streams.stdout.

## Output
- result.json on success
- reject.json on validation or parse failure

## Validation rules
- capture_format must be code_driven_render_style_cli_v1
- stdout lines are parsed as JSON objects with type=check, id, status in pass|fail|skip
- duplicate check ids are rejected
- checks are sorted by id; summary counts are derived from normalized checks
