# obsidian_embed_wikilink_harvest

First-version workflow for harvesting Obsidian embed wikilinks (`![[...]]`) from files listed in `file_list.json`.

## Setup

- Python 3.11+
- No external dependencies (uses standard library only).

## Usage

```bash
python3 obsidian_embed_wikilink_harvest.py --input path/to/file_list.json --output_dir path/to/output
```

- `--input`: Path to `file_list.json` (required).
- `--output_dir`: Directory to write `embed_links.json` and `summary.md` (default: current directory).

## Outputs

- `embed_links.json`: Array of objects, each with `file`, `line`, `target`, `alias`, and `raw` fields.
- `summary.md`: Markdown summary report with counts and details.

## Notes

- This is a planning-stage draft. It follows the idea's scope: reads `file_list.json`, extracts embed links, writes `embed_links.json`. Does not connect to network, does not author content, does not classify or style.
- Language policy: report text should adapt to input data language and user locale; current draft uses English as fallback.
