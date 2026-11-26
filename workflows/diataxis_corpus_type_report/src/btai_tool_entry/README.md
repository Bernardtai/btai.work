# diataxis_corpus_type_report

## Setup

- Python 3.11+
- Runtime delegates to `work/document_organize` via `nas_bridge` (no extra pip deps).

## Run

```bash
python3 work/diataxis_corpus_type_report/diataxis_corpus_type_report.py \
  --input path/to/file_list.json \
  --output-dir path/to/out
```

## Output

- Primary: `diataxis_corpus_report.json` (schema `diataxis_corpus_type_report/1`, fields such as `check_focus`, `findings`, `ok`).
- Sidecars from the input directory (e.g. `doc.md`, `guide.md`, `reference.md`) are copied into `--output-dir` when present.
- Invalid `file_list.json` (`files` not a list) writes `reject.json` and exits 0.

## Notes

- Does not connect to the network.
- Does not generate an HTML site.