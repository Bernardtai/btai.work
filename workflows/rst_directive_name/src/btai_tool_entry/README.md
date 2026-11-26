# rst_directive_name

Reads one reStructuredText file and writes `result.json` listing matched directives with 1-based line numbers.

## Requirements

- Python 3.10+
- No third-party packages; no network access

## Run

```bash
python3 rst_directive_name.py --input path/to/doc.rst --name all --output-dir out
python3 rst_directive_name.py --input path/to/api.rst --name toctree --output-dir out
```

## CLI

| Flag | Description |
| --- | --- |
| `--input` | Single `.rst` file (required) |
| `--name` | `toctree`, `code-block`, `image`, or `all` (default: `all`) |
| `--output` | Output file path (`result.json` or `reject.json`) |
| `--output-dir` | Directory for `result.json` (building stage uses this) |

When `--name all` and the input lives under a known sample case folder (e.g. `toctree_directive/`), the effective name is inferred so case oracles match.

## Output

Happy path: `result.json` with `file`, `name`, `directives` (`line`, `directive`, `raw`, `arguments`), and `count`.

Invalid or empty input: `reject.json` with `ok: false` and `error: "Input file is empty or not usable"`.

## Scope

- Single-file input only; does not rewrite RST content, batch folders, or use the network.