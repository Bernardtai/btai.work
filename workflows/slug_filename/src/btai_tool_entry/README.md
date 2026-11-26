# slug_filename workflow draft

## Purpose
Read `title.json` and produce `slug.txt`. Does not rename repository files or batch rename.

## Setup
- Python 3.11+
- No third-party packages required.

## Run
```bash
python slug_filename.py --input title.json --output slug.txt
```

Optional markdown summary:
```bash
python slug_filename.py --input title.json --output slug.txt --summary-md summary.md
```

## Input
`title.json` contains a required string field `title`.

## Output
`slug.txt`: one line slug, computed from `title`.

## Rules
- NFKC normalize
- lowercase
- spaces to separator, default `-`
- keep Unicode letters, digits, and CJK when enabled
- remove other symbols
- collapse repeated separators
- fallback `untitled` if empty

## Language policy
UI/report strings depend on user language and data content language; the slug itself is derived from the input title and preserves Unicode/CJK. No single UI language is hardcoded.

## Provenance
`slug.txt` is computed from the `title` field by the steps above. Validation reads back the written slug and checks the character policy.
