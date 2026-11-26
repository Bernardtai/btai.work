# har_summary planning draft

This folder contains the first-version planning draft for workflow_id=har_summary.
It stays inside planning only; do not advance to building or evaluating from this draft.

## Setup

- Python 3.9+ only.
- No third-party dependencies.
- No network access is used.

## Run

```bash
python3 har_summary.py trace.har --top-n 1 --output-dir out
```

## Outputs

- `out/har_summary.md` is the primary human-readable Markdown report (`output_format=md`).
- `out/har_summary.json` is the auxiliary JSON artifact required by the scoped deliverable `交付 har_summary.json`.

## Notes

- Inputs are read only from the provided HAR file.
- Counts, totals, and slowest requests are computed from `log.entries`.
- The report labels follow the requested/user language and data content language; URLs and HTTP values remain data values.
