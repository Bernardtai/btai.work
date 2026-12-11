# sy_style_100 draft

First-version deterministic CLI transform for code_driven_render_style_cli_v1 captures.

## Setup
No third-party packages. Python 3.10+ recommended.

## Run
python sy_style_100.py --input verification_capture.json --output-dir out

## Input
JSON object with capture_format, recorded_at, command.argv, command.exit_code, streams.stdout.

## Output
- result.json on success (exit code 0)
- reject.json on validation, parse, decode, or unexpected internal failure (exit code 0, controlled rejection, no traceback; stale result.json is removed)
- reject.json contains {"ok": false, "error": "<message>"}
- every output file is written as UTF-8 with a trailing newline; lone surrogates in strings are replaced so writing can never crash

## result.json structure
Top-level keys in order: ok, schema, capture_format, summary, checks, provenance.
- capture_format is always the constant code_driven_render_style_cli_v1
- summary keys: total_checks, passed, failed, skipped
- checks: list of {id, status, detail}, sorted by id, values stripped, status lowercased
- provenance keys: command_argv, exit_code, recorded_at (preserved from the capture)

## Validation rules
- capture_format must be code_driven_render_style_cli_v1
- recorded_at must be an ISO-8601 string
- stdout lines are parsed as JSON objects with type=check, id, status in pass|fail|skip
- duplicate check ids are rejected
- checks are sorted by id; summary counts are derived from normalized checks
- input files that are not valid UTF-8, invalid JSON, or otherwise unreadable are reported via reject.json
- any unexpected internal error is also reported via reject.json; the CLI never exits non-zero and never prints a traceback for rejected inputs
