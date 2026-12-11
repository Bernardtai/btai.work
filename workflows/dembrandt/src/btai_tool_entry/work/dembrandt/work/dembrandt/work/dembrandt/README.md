# dembrandt workflow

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

Concrete example:

```bash
python workflow.py --input capture.json --output result.json
```

Localized messages:

```bash
python workflow.py --input <input> --output <output> --lang zh-TW
```

## Flags

- `--input` (required): path to the local JSON capture file.
- `--output` (required): path where result.json is written on success
  (default: `result.json`).
- `--lang` (optional): message language, `en` (default) or `zh-TW`.

## What it does

- Reads one local JSON capture supplied with `--input`.
- Validates the required dembrandt identity fields: `tool` (must be
  `dembrandt`), `url` (non-empty string), `version` (non-empty string),
  `capturedAt` (ISO-8601 string).
- Preserves `colors[].value` and `summary.primaryColor` hex strings as given
  (no case folding).
- Preserves array order; no value normalization is applied to the capture.
- On success (exit code 0), writes result.json containing the capture payload
  merged with `"ok": true`:

  - the merged payload, including the top-level `ok` key, is sorted
    recursively in lexicographic order, so `ok` occupies its lexicographic
    position among the top-level keys (for a capture with top-level keys
    `capturedAt`, `colors`, `summary`, `tool`, `url`, `version` the output
    order is `capturedAt`, `colors`, `ok`, `summary`, `tool`, `url`,
    `version`),
  - serialization: UTF-8 JSON, `indent=2`, `ensure_ascii=False`, trailing
    newline.

- On any failure (unreadable input, non-UTF-8 bytes, invalid JSON, non-object
  root, missing/invalid identity fields, write errors), writes `reject.json`
  next to `--output` (or to `--output` itself when it is already named
  `reject.json`) containing `{"error": "<localized message>", "ok": false}`,
  prints that single-line message to stderr, and exits with status 1.
  Exit code 1 is the expected rejection path, not a crash: failures never
  leak a traceback, and the `--output` file itself is not written on
  rejection.

## Output contract

- Success (exit code 0): the `--output` file contains the capture payload
  merged with `"ok": true`, every object's keys (including the top-level
  `ok` key) sorted recursively in lexicographic order; UTF-8 JSON,
  `indent=2`, `ensure_ascii=False`, trailing newline.
- Rejection (exit code 1): `reject.json` beside `--output` contains
  `{"error": "<localized message>", "ok": false}` in the same serialization
  style; the message is also printed to stderr.

### Rejection cases (en messages)

| Case | Message |
| --- | --- |
| unreadable input | `Cannot read input file: <detail>` |
| invalid JSON / non-UTF-8 bytes | `Invalid JSON in capture file: <detail>` |
| non-object root | `Invalid capture: top-level JSON value must be an object.` |
| missing field | `Invalid capture: missing required field '<field>'.` |
| wrong field type | `Invalid capture: field '<field>' must be a string.` |
| non-dembrandt tool | `Invalid capture: field 'tool' must be 'dembrandt'.` |
| bad capturedAt | `Invalid capture: field 'capturedAt' must be an ISO-8601 timestamp.` |
| write error | `Could not write output: <detail>` |

## Verification

```bash
python diff_oracle.py
```

Runs the workflow on the sample capture(s) inside a temporary directory and
compares the produced files against the sample oracles on three layers: bytes,
parsed JSON structure (first differing path), and object key order at every
nesting level. The previous `__pycache__/workflow.cpython-312.pyc` was stale
(bytecode of the old implementation); it has been replaced with an invalid
marker file so Python always recompiles `workflow.py` from current source.
Delete the whole `__pycache__` directory next to `workflow.py` before
verifying if it reappears.
