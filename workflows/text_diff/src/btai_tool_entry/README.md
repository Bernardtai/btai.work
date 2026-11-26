# text_diff planning draft

Generate a UTF-8 unified diff for exactly two text files. This draft does not merge files and does not scan directories.

## Setup
No external Python packages are required. Use Python 3.10+.

## Run
House building gate (resolves `after.txt` beside `before.txt`, writes `unified.patch` + `after.txt`):
```bash
python3 text_diff.py --input before.txt --output after.txt
```

Direct two-file invocation:
```bash
python3 text_diff.py before.txt after.txt --output unified.patch
```

Sample oracle verification:
```bash
python3 text_diff.py --sample-build --repo-root <AI-BTAI root>
```

Optional context lines:
```bash
python3 text_diff.py before.txt after.txt --context-lines 3 --output unified.patch
```

## Output
- `unified.patch` is written as UTF-8 unified diff.
- A Markdown summary is printed to stdout for review; patch hunks and line counts come from `difflib.unified_diff`.

## Scope guard
- Does not perform three-way merge.
- Does not scan directories.
