# dembrandt planning draft

## Run

```bash
python workflow.py --input <input> --output <output>
```

Equivalent entry points (all accept the same flags):

```bash
python main.py --input <input> --output <output>
python -m dembrandt --input <input> --output <output>
python . --input <input> --output <output>
```

Localized messages:

```bash
python workflow.py --input <input> --output <output> --lang zh-TW
```

Concrete example:

```bash
python workflow.py --input capture.json --output result.json
```

## Flags

- `--input` (required): path to the local JSON capture file.
- `--output` (required): path where result.json is written on success.
- `--lang` (optional): message language, `en` (default) or `zh-TW`.

## What it does

- Reads one local JSON capture supplied with --input.
- Validates required dembrandt identity fields: tool (dembrandt), url, version, capturedAt (ISO-8601).
- Recursively sorts object keys lexicographically.
- Preserves colors[].value and summary.primaryColor hex strings as given (no case folding).
- Preserves array order unless a documented stable sort is added later.
- Writes result.json with ok true on success.
- Writes reject.json with ok false and error on invalid JSON, non-object root, missing required fields, or non-dembrandt payloads.

## Output contract

- Success (exit code 0): the `--output` file contains the capture payload merged with
  `"ok": true`, serialized as UTF-8 JSON with `indent=2`, `ensure_ascii=False`, a
  trailing newline, and every object's keys recursively sorted lexicographically
  (including the top-level `ok` key).
- Rejection (exit code 1): `reject.json` is written next to `--output` containing
  `{"error": "<localized message>", "ok": false}` in the same serialization style;
  the message is also printed to stderr. The `--output` file itself is not written
  on rejection. Exit code 1 here is the expected rejection path, not a crash.

### Rejection cases (en messages)

| Case | Message |
| --- | --- |
| unreadable input | `Cannot read input file: <detail>` |
| invalid JSON | `Invalid JSON in capture file: <detail>` |
| non-object root | `Invalid capture: top-level JSON value must be an object.` |
| missing field | `Invalid capture: missing required field '<field>'.` |
| wrong field type | `Invalid capture: field '<field>' must be a string.` |
| non-dembrandt tool | `Invalid capture: field 'tool' must be 'dembrandt'.` |
| bad capturedAt | `Invalid capture: field 'capturedAt' must be an ISO-8601 timestamp.` |

## Verification

```bash
python diff_oracle.py
```

Runs the workflow on the sample capture(s) inside a temporary directory and compares
the produced files against the sample oracles on three layers: bytes, parsed JSON
structure (first differing path), and object key order at every nesting level.
