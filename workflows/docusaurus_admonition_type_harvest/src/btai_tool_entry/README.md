# docusaurus_admonition_type_harvest

Harvest Docusaurus `:::note|tip|warning|danger|info` admonition markers from files listed in `file_list.json`.

## Setup

- Python 3.11+
- No network access required.

## Run

```bash
python3 work/docusaurus_admonition_type_harvest/docusaurus_admonition_type_harvest.py \
  --input path/to/file_list.json \
  --output-dir out
```

Sample build (matches `testing.md` oracles):

```bash
python3 work/docusaurus_admonition_type_harvest/docusaurus_admonition_type_harvest.py --sample-build
```

## Outputs

- `admonitions.json`: harvest payload (`schema` `docusaurus_admonition_type_harvest/1`).
- `reject.json`: when `file_list.json` has an invalid `files` field (invalid_input case).
- Companion files from the input directory are mirrored into the output directory when present.

## Scope

Reads `file_list.json` locally. Does not connect to network or author content.