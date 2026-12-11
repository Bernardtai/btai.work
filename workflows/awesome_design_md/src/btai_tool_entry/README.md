# awesome_design_md planning draft

Run setup checks:

- Python 3.10+
- No third-party dependencies

Example:

```bash
python awesome_design_md.py --input-dir data/documents/awesome_design_md/cases/positive --output-dir out
```

Outputs:

- `theme.json` on success with `schema: awesome_design_md/theme/1`
- `reject.json` on failure with `{ "ok": false, "error": "..." }`

Scope notes:

- Parses simple top-level `key: value` front matter only.
- Normalizes hex colors to lowercase six-digit form with leading `#`.
- Does not call paid LLMs, render styled HTML, take screenshots, or connect to live design tools.
