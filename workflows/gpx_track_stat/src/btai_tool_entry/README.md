# gpx_track_stat (planning draft)

## Run
```bash
python gpx_track_stat.py --input input.json --output-dir out
```

## Setup
- Python 3.10+.
- No third-party packages are required for this planning draft.

## Scope
- One GPX track per run.
- stat must be one of `point_count`, `climb`, or `bounding_box`.
- Outputs are `result.json` on success and `reject.json` on rejection.
- No network, no batch/directory ingestion, no map rendering, no GPX editing or track merging.

## Language
- JSON keys and error codes stay stable for machine consumers.
- Human-readable message text follows the user language and data content language where available; numeric formatting is locale-neutral.

This is planning-only code and must not be deployed as a building/evaluating artifact.
