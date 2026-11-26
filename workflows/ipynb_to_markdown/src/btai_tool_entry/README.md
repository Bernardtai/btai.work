# ipynb_to_markdown — planning draft

## Scope
- Convert Jupyter notebook to Markdown using **stored** cell outputs only.
- Deliver `notebook.md` (code as fenced blocks; stream/result outputs as `text` fences).

Out of scope:
- Do not execute notebook cells.

## Setup
No third-party packages. Python 3.10+.

## Run
```bash
python ipynb_to_markdown.py --input notebook.ipynb --output notebook.md
```

Optional flags:
- `--title "My Notebook"` — heading level-1 title (default: capitalized input stem, e.g. `notebook` → `Notebook`).
- `--no-outputs` — skip stored outputs in the Markdown.

## Sample build
```bash
python ipynb_to_markdown.py --sample-build
```

Runs `planning/ideas/workflows/ipynb_to_markdown/testing.md` cases against sample oracles and updates `planning/.building_artifacts/ipynb_to_markdown/eval.json` on pass.

## Behaviour
- Reads notebook JSON; validates `cells` and `nbformat`.
- Markdown cells pass through as Markdown.
- Code cells emit a `python` fenced block, then each stored output as a `text` fence (`stream`, `execute_result` text/plain, or `error` traceback).
- Trailing newlines inside fences match BTAI nb→md mapping (code source and stream text are trimmed of a single trailing newline before closing fences).
- Does not execute any cell.

## Planning only
This draft lives under `planning/work/` only; not packaged for production deploy.