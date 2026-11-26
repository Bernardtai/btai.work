# epub_pack_view (planning draft)

## Run

```bash
python epub_pack_view.py --input book.epub --view metadata --output result.json
python epub_pack_view.py --input book.epub --view manifest --output-dir out
python epub_pack_view.py --input book.epub --view spine --output result.json
```

`view` must be one of: `metadata`, `manifest`, `spine`.

## Setup

Python 3.10+ with standard library only. No third-party packages are required for this first draft.

## Output

Writes `result.json` containing the selected EPUB OPF segment. The file is UTF-8 and preserves source text content.

## Language

Messages follow the user language where available; JSON values preserve the language/content of the input EPUB. Do not hardcode a single UI locale.

## Scope

Single EPUB input only. No network, no directory scan, no batch processing, no login/publish.
