# gzip_member_field — planning draft

Status: planning only. This draft lives under `planning/work/gzip_member_field/` and is not a built or deployed workflow.

## Setup

- Python 3.8+
- No third-party dependencies

## Run

```bash
python3 planning/work/gzip_member_field/gzip_member_field.py --input params.json --output-dir out
```

Optional CLI mirror of the field parameter:

```bash
python3 planning/work/gzip_member_field/gzip_member_field.py --input params.json --output-dir out --parameter fname
```

The `field` value in `params.json` wins when both are present.

## params.json example

```json
{
  "schema": "gzip_member_field/1",
  "field": "fname",
  "member_b64": "H4sI..."
}
```

Use exactly one of `member_b64` or `member_path`.

## Output

- `out/result.json` on success:
  `{ "ok": true, "schema": "gzip_member_field/1", "field": "...", "value": ... }`
- `out/reject.json` on failure:
  `{ "ok": false, "error": "..." }`
- Non-zero exit code on failure.

## Scope reminder

Only parses the first gzip member header. No inflate, no multi-member scan, no footer fields, no network I/O.
