# tcx_lap_total (planning draft)

Planning-only first version for summing one direct lap-level metric from a single TCX 2.x file.

## Setup
- Python 3.10+
- No third-party packages.

## Run
```bash
python tcx_lap_total.py --input activity.tcx --metric DistanceMeters --output result.json
# or
python tcx_lap_total.py --input activity.tcx --metric TotalTimeSeconds --output-dir .
```

`--metric` must exactly match a direct lap child element local name (namespace-aware), e.g. DistanceMeters, TotalTimeSeconds, Calories.

## Output
Writes `result.json` only:
- Success: `{'ok': true, 'metric': '...', 'lap_count': N, 'total': <number>, 'unit': '...'}`
- Failure: `{'ok': false, 'metric': '...', 'error': '...'}`

No charts, lap tables, network, FIT/GPX conversion, or multi-file aggregation.

Language: JSON keys are stable English identifiers. Human-readable error strings should follow user language when provided; otherwise fall back to data content language, then English.

## Draft status
Planning-only. Do not advance to building/evaluating in this response.
