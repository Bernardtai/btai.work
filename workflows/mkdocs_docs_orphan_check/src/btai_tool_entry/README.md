# mkdocs_docs_orphan_check planning draft

This folder is a planning-only first draft for workflow `mkdocs_docs_orphan_check`.

## Setup

- Python 3.11+
- No network access required.

## Run

```bash
python3 mkdocs_docs_orphan_check.py \
  --nav-tree /path/to/mkdocs_nav_tree.json \
  --docs-manifest /path/to/docs_manifest.json \
  --output-dir /path/to/out \
  --report-name mkdocs_orphan_report.json \
  --lang auto \
  --markdown-summary
```

## Output

- `mkdocs_orphan_report.json` — machine-readable comparison result.
- `mkdocs_orphan_report.md` — optional Markdown summary.

## Scope notes

- Compares `mkdocs_nav_tree.json` and `docs_manifest.json`.
- Does not write MkDocs `not_in_nav`.
- Does not generate or modify nav.

Language: labels and messages follow the detected data language and `--lang` override.
