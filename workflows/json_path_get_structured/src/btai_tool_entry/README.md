# json_path_get_structured

Planning-stage draft for resolving a single dot/bracket JSON path in a local `input.json`.

## Run

```bash
python json_path_get_structured.py --input input.json --output-dir .
```

## Input contract

`input.json`:

```json
{
  "document": { "items": [ { "meta": { "id": 42 } } ] },
  "path": "items[0].meta.id"
}
```

## Output contract

Success `result.json`:

```json
{ "ok": true, "path": "items[0].meta.id", "value": 42 }
```

Invalid path `result.json`:

```json
{ "ok": false, "error": "invalid_path", "path": "items[9].meta.id" }
```

Preflight failure `reject.json`:

```json
{ "ok": false, "error": "invalid_request: missing document or path" }
```

Exit code is 0 when `result.json` is written (including `invalid_path`). Preflight failures write `reject.json` and use exit code 2.

## Notes

- No network, no LLM, no alternate query languages.
- Uses only Python 3.12+ stdlib.
