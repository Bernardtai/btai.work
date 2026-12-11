# text_diff_line_ranges (draft)

Line-level UTF-8 text diff workflow. Read two UTF-8 strings (or files resolved to UTF-8), compute line-oriented differences, and write auxiliary `result.json` with 1-based before/after line ranges and snippets.

## Setup

- Python 3.10+
- No external dependencies.

## Run

```bash
python main.py --before before.txt --after after.txt --output result.json
```

Or read a JSON payload from stdin containing `before_text` and `after_text`:

```bash
echo '{"before_text":"a\nb\n","after_text":"a\nc\n"}' | python main.py --stdin --output result.json
```

## Output

Auxiliary `result.json` shape:

```json
{
  "ok": true,
  "changes": [
    {
      "kind": "replace",
      "before": {"start_line": 1, "end_line": 1, "snippet": "a"},
      "after": {"start_line": 1, "end_line": 1, "snippet": "b"}
    }
  ],
  "stats": {"before_lines": 2, "after_lines": 2, "change_count": 1}
}
```

On validation failure, output `ok: false` with a localized `error` string and do not write a success oracle.

## Notes

This is planning-stage draft code under `planning/work/text_diff_line_ranges/`. Update the existing `data/work/text_diff_line_ranges/main.py` using this approach, preserving any previous useful validation and schema work.