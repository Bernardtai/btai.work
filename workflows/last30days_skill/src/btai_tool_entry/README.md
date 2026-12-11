# last30days_skill — offline capture normalizer (first draft)

Normalize one captured last30days research-engine run record into canonical JSON with
ranked evidence, source diagnostics, and degraded-run warnings.

## Scope

- In scope: normalize a captured last30days run record into canonical JSON; deliver `result.json`.
- Out of scope: multiple files, network access, an agent rewriting the workflow.
- Offline only: no network calls, no reading a sibling result file, no live research engine run.

## Setup

No third-party packages. Python 3.10+ standard library only.

```bash
python3 --version   # 3.10 or newer
```

## Run

```bash
python3 normalize_last30days.py --input path/to/run_capture.json --output path/to/result.json
```

Exit code `0` means the primary `--output` file was written; exit code `2` means only
`reject.json` (with `ok: false` and `error`) was written beside the run directory.

## Output contract

`result.json` keys:

- `ok` — `true` on success.
- `capture_version`, `run_id`, `query` — echoed from the input capture.
- `window` — `window_days`, `started_at`, `ended_at`, `start_epoch`, `end_epoch`.
- `evidence_ranked` — deduplicated evidence sorted by score desc, recency desc, `evidence_id` asc,
  each item carrying `rank`, `evidence_id`, `source_id`, `score`, `published_at`.
- `source_diagnostics` — per source `status`, `ok`, `error_count`, `errors`, `hit_count`,
  `contributed_ranks`, `truncated`.
- `warnings` — degraded-run conditions: source errors, truncation flags, partial coverage, clock skew.
- `counts` — `evidence`, `sources`, `warnings`.

Language: keys and enum values are language-neutral; warning/diagnostic text is rendered in the
user's language when supplied, otherwise in the dominant language of the capture's query/text
fields, with a plain ASCII fallback. No locale is hardcoded.

## Local checks

- Positive fixture `fixture_mixed_degraded` must match the golden `result.json`
  (rank order, diagnostics, warnings).
- Negative fixture `invalid_input` must emit `reject.json` and must not write `result.json`.

Run the draft against a capture and diff the output against the golden file:

```bash
python3 planning/work/last30days_skill/normalize_last30days.py fixtures/fixture_mixed_degraded/run_capture.json
python3 -m json.tool result.json > /tmp/result.pretty.json
```

This is a planning-stage draft; no building or evaluating has been performed.
