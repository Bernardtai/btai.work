# gitignore_rule_match

Offline Python CLI that applies gitignore-style rules to a JSON list of paths.

## Run

```bash
python3 tool.py --input request.json --output-dir out
```

Valid input writes `out/result.json` and exits 0.
Invalid input writes `out/reject.json` and exits 2.

## Input

```json
{
  "rules": ["*.log", "!keep.log", "build/"],
  "paths": ["a.log", "keep.log", "build/x.txt"]
}
```

## Output

Valid input writes `result.json` with paths in input order:

```json
{
  "matches": [
    {"path": "a.log", "ignored": true}
  ]
}
```

Invalid input writes `reject.json` exactly as:

```json
{"ok": false, "error": "rules must be an array of strings"}
```

or

```json
{"ok": false, "error": "paths must be an array of strings"}
```

## Notes

- Python standard library only.
- No network, no HTML report, and no reading a sibling result.json.
- Paths are copied unchanged and are never reordered.
- Human-facing help or documentation follows the user's language and the language of the input data; JSON keys and protocol error strings stay stable for machine use.
