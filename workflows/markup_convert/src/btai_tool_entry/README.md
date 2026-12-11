# markup_convert draft

Planning-only first version. Converts one JSON/YAML/TOML file to another via `to`.

## Setup
- Python 3.11+ recommended for `tomllib`.
- Install optional dependencies:
  `python -m pip install pyyaml tomli-w`

## Run
`python convert_markup.py input.yaml --to json`
or
`python convert_markup.py input.toml --to yaml --output output.yaml`

Sample build (testing.md oracles):
`python convert_markup.py --sample-build --repo-root <repo>`

## Scope
- Single file conversion among JSON/YAML/TOML.
- Output is `output.<ext>` unless `--output-path` is provided.
- No schema validation.
- No source-code pretty-printing.
- Messages should follow user language and data content language; do not hardcode a single UI language.
