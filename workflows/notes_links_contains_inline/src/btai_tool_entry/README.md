# notes_links_contains_inline — planning draft

## Scope
- Read one `.markdown` input file.
- Extract `[label](target)` inline link pairs outside fenced code blocks.
- Preserve source order.
- Write `result.json`.
- Use only the Python standard library; no network, no directory scan, no content rewriting.

## Run
```bash
python notes_links_contains_inline.py --input input.md --output result.json
# or
python notes_links_contains_inline.py --input input.md --output-dir out/
# sample gate (testing.md cases):
python notes_links_contains_inline.py --sample-build --repo-root /data
```

## Output
`result.json` is a JSON array in source order. Each item has string fields `label` and `target`.

## Language
User-facing text follows the user language; extracted label/target text preserves the input data language. Code comments and README stay English for this planning draft.

## Notes
Fenced code blocks using ``` or ~~~ are ignored. Image syntax `![alt](src)` is not treated as a link.
