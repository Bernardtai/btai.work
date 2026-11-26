# list_headers_parse draft

Run:

```bash
python3 list_headers_parse.py --input message.eml --output-dir out
```

Outputs:

- `out/list_headers.json` when the `.eml` is usable
- `out/reject.json` (`ok: false` and a clear `error`) when the input file is empty or not usable

Sample gate:

```bash
python3 list_headers_parse.py --sample-build
```

Scope:

- Extracts `list_id`, `list_post`, `list_help`, `list_archive`, `list_owner`, and `list_unsubscribe` from one `.eml`.
- Does not request unsubscribe URLs and does not send email.