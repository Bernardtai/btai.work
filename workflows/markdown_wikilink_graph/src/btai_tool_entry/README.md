# markdown_wikilink_graph — planning draft

Planning-only scaffold for the `markdown_wikilink_graph` workflow. It reads a `file_list.json` (or a directory of `.md` files), extracts `[[target]]` and `[[target|alias]]` wikilinks, and writes:

- `file_list.json` — auxiliary graph data with `nodes` and `edges`.
- `wikilink_graph_summary.md` — Markdown summary for human review.

## Setup

- Python 3.11+
- No external packages required.

## Run

```bash
python3 planning/work/markdown_wikilink_graph/markdown_wikilink_graph.py \
  --input data/documents/markdown_wikilink_graph/file_list.json \
  --output-dir out/markdown_wikilink_graph
```

Optional:

```bash
--encoding utf-8
--lang auto
```

`--lang auto` chooses the summary language from the input data language where possible; explicit `--lang zh-Hant` or `--lang en` overrides it.

## Notes

This is planning/work scaffold only. Do not advance to building or evaluating from this file.
