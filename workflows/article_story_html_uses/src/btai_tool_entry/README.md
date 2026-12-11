# article_story_html_uses

Planning draft for a single-file Python CLI that reads one HTML input, lists h1-h6 heading tag and text in source order, ignores headings inside <script> elements, and writes result.json.

## Requirements

- Python 3.11+ (standard library only; no third-party packages)
- No network access

## Run

```bash
python article_story_html_uses.py --input input.html --output result.json
```

or:

```bash
python article_story_html_uses.py --input input.html --output-dir out
```

`--output-dir` writes `result.json` inside the directory.

## Output

- `result.json` contains `{"headings":[{"tag":"h1","text":"..."}, ...]}`.
- The CLI also prints a Markdown summary to stdout for the primary md output format.
- Headings inside `<script>` are ignored.
