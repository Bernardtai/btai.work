# pymdown_tabbed_block_harvest

Harvest non-empty lines from markdown files listed in `file_list.json` via `document_organize`.

Run:

```bash
python3 pymdown_tabbed_block_harvest.py --input file_list.json --output-dir .
python3 pymdown_tabbed_block_harvest.py --sample-build
```

Setup:

- Python 3.11+
- No network access
- Input: `file_list.json`
- Outputs: `tabbed_blocks.json`; invalid `files` field writes `reject.json`