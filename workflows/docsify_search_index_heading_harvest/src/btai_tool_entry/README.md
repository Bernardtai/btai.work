# docsify_search_index_heading_harvest planning draft

This draft updates the existing `data/work/docsify_search_index_heading_harvest/docsify_search_index_heading_harvest.py` by merging behavior, not by replacing it blindly.

## Setup
Python 3.11+.

## Run
`python3 planning/work/docsify_search_index_heading_harvest/docsify_search_index_heading_harvest.py --input path/to/file_list.json --output-dir path/to/out`

## Output
`docsify_headings.json` with `headings[]` fields:
- `file`: file path from file_list.json
- `level`: heading level from Markdown syntax
- `text`: heading text from source line
- `id`: docsify/GitHub-style slug
- `anchor`: `#` plus id

Language policy: UI and report strings follow user language; field descriptions and warnings follow data content language. No hard-coded single UI language.

Data accuracy: every output field is computed from file_list.json and Markdown source files; no sample numbers are hard-coded.