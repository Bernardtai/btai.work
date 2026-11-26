# json_schema_compile_report

## Setup

Production zip bundles `vendor/check-jsonschema` (see `rrule_expand` pattern) so `uvx render` does not rely on host PATH.

For local dev without the zip:

```bash
pip install check-jsonschema
```

## Run

```bash
python json_schema_compile_report.py --input path/to/schema.json --output-dir out
```

## Outputs

- `out/json_schema_compile_report.json` with `draft`, `valid`, `errors`, `defs`, `required_paths`.
- `out/report.md` with `## 來源與致謝` at the top and the source link.

## Scope notes

- Validates one JSON Schema against its metaschema using check-jsonschema.
- Does not validate instance files, does not diff two schemas, and never invents `valid=true` on failure.
- JSON keys remain English identifiers. Human-readable report text follows user language and schema content language where present.
