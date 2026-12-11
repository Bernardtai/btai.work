# markdown_frontmatter_split (planning draft)

## Setup
- Python 3.11+（stdlib + `work/document_organize` 共用解析；無需額外 pip 套件）

## Run
`python3 work/markdown_frontmatter_split/markdown_frontmatter_split.py --input doc.md --output-dir out`

## Sample build
`python3 work/markdown_frontmatter_split/markdown_frontmatter_split.py --sample-build --repo-root /data`

## Output
Writes `frontmatter.json` with keys: source, format, has_frontmatter, frontmatter, body, warnings.

## Notes
- Does not validate business schema and does not rewrite body wording.
- Language policy: warnings/field descriptions follow data content language and user language; no hardcoded single UI locale.