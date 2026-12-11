# doccode_single_sourcing_inventory

Setup: Python 3.11+.

Run:

```bash
python3 work/doccode_single_sourcing_inventory/doccode_single_sourcing_inventory.py --input path/to/file_list.json --output-dir out
```

Sample build (testing.md cases):

```bash
python3 work/doccode_single_sourcing_inventory/doccode_single_sourcing_inventory.py --sample-build
```

Outputs:

- `single_source_report.json` (primary machine report)
- Sidecar files from the input directory (e.g. `doc.md`, `guide.md`, `reference.md`) when present

Language notes:

- Labels, warnings, and headings follow `--language`, user language, or inferred data language.
- Input data strings are preserved in their original language.
- No network access, no content rewriting, and no classification/style decisions are performed.
