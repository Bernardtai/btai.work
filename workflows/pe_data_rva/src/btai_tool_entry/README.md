# pe_data_rva draft

Run/setup:
- Requires Python 3.10+.
- No external packages.
- Input: request JSON with schema, data_directory, and exactly one of pe_path or pe_bytes_base64.
- Run: python pe_data_rva.py request.json
- Output: result.json on success, reject.json on failure.
- Scope: reads one PE data directory RVA/Size only; no full PE analysis, no network, no multi-file batching.

Language policy:
- Human-readable messages follow the user language hint when provided and the language of input data; JSON field names stay spec-defined English for machine readers.
- No hardcoded single UI language.

Notes:
- This is a first-version planning draft; update existing files in planning/work/pe_data_rva/ rather than replacing the workflow.
