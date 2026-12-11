# track_index_srt_numbers

## Run

```bash
python3 track_index_srt_numbers.py --input input.srt --output result.json
```

or

```bash
python3 track_index_srt_numbers.py --input input.srt --output-dir out/
```

## Setup

Python 3.9+ standard library only. No network access and no directory scan.

## Output

- `result.json`: `ok: true` and `first_gap` (object with `after_index`, `expected_next`, `actual_next`, or `null` when indexes are consecutive from 1).
- `reject.json`: `ok: false` and `error` when the file has no SubRip cue index blocks (exit code 2).

The input file is copied into the output directory under its original basename (required by sample builds). One `.srt` in, then `result.json` or `reject.json`.
