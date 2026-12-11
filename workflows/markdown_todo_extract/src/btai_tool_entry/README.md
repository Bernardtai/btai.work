# markdown_todo_extract

Deterministic Markdown task-list extractor. It reads a `.md` file or inline Markdown string, finds GitHub-style checklist lines, and writes `todos.json` plus `result.json`.

## Setup

- Python 3.10+ with only the standard library.
- No network access is required.

## Run

```bash
python todo_extract.py --input-md path/to/input.md --output-dir out
python todo_extract.py --input-md '- [ ] inline task' --output-dir out
```

## Output

- `todos.json`: object with a `todos` array containing `line`, `text`, and `checked`.
- `result.json`: object with `ok`, `todos_path`, and `count`.

## Notes

- Line numbers are 1-based and follow the original Markdown order.
- Fenced code blocks are skipped.
- Human-facing labels and warnings should follow the user language and the input data language; do not hard-code a single UI language.
- Parsing is deterministic and does not call external LLM APIs.
