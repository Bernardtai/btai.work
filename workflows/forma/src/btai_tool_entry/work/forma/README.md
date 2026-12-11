# Forma headless build capture normalizer

Offline CLI that normalizes a captured Forma-3D headless build run into canonical `result.json`.

## Run

python work/forma/forma_normalize.py --capture-dir /path/to/capture --output result.json --pretty

The build runner may equally pass the capture location positionally:

python work/forma/forma_normalize.py /path/to/capture --output result.json --pretty

## Inputs
- Capture root directory or single `.markdown` capture file: pass it positionally (build runner form) or via `--capture-dir`/`--capture-path`; when both are given the flag wins, and at least one must be present.
- `--output` optional: output JSON path.
- `--strict` optional: fail on unknown top-level vendor JSON keys.
- `--pretty` optional: indent JSON.
- `--language` optional: user language hint; output language also follows data content language.

## Outputs
- `result.json`: canonical payload with keys `schema_version`, `run_id`, `started_at`, `finished_at`, `exit_code`, `status`, `messages`, `environment`, `forma`, `artifacts`, `language` (in that order).
- Default location when `--output` is omitted: `result.json` inside the capture directory (directory mode) or next to the single `.markdown` capture file.
- `reject.json`: written instead of `result.json` whenever the capture is rejected — missing required `manifest.json` (`code: missing_manifest`), out-of-scope flags (`features.on_demand` or `llm.openrouter` true, `code: out_of_scope`), empty capture, non-`.markdown` capture file, corrupt vendor JSON, unknown strict keys (`code: invalid_capture`). A missing capture location and argparse usage errors also reject with `code: invalid_capture` (argparse never exits with code 2). Unexpected internal errors are also caught and land a `reject.json` with `code: invalid_capture`, so a crash never means "no output". Shape: `{"code": ..., "message": ..., "language": ...}`. Always written to the directory of the resolved output path (or the working directory when no output location can be resolved), before exiting with 1. The sibling `result.json`/`reject.json` files inside a capture are never read as input.

## Exit codes
- `0`: normalization succeeded and `result.json` was written.
- `1`: capture rejected (or unexpected internal error); `reject.json` is always written to disk before exiting with 1.

## Scope
- In scope: normalize a captured Forma-3D headless build run into canonical JSON; deliver `result.json`.
- Out of scope: network access, multiple files, an agent rewriting the workflow, reading a sibling result file.

## Setup
No third-party packages. Python 3.10+ standard library only.
