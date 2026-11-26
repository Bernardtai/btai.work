# adr_markdown_link_harvest (planning draft)

Planning-only first draft for workflow `adr_markdown_link_harvest`.

## Run
```bash
python3 work/adr_markdown_link_harvest/adr_markdown_link_harvest.py --input path/to/file_list.json --output-dir out
```

## Setup
- Python 3.11+
- No network access required.
- No third-party packages required.

## Outputs
- `adr_links_index.json` (structured link harvest index)

## Scope
- Reads `file_list.json` and produces an ADR link index.
- Does not connect to the network, write content, or classify/style links.

## Language
Labels in `summary.md` follow the user language and the language of the input data content. The draft detects CJK content and switches labels; it does not hardcode a single UI locale.
