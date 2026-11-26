# open_graph_tags_check

First-version planning draft for `planning/work/open_graph_tags_check/`.

## Purpose
Check Open Graph required tags in one HTML page.

## Run

```bash
python og_check.py --input page.html --output-dir out
python og_check.py --sample-build
```

## Output
- `out/og_report.json` — `schema` / `profile` / `ok` / `required` / `missing` / `present` / `optional_present`（approach-direction 契約）。
- `out/reject.json` — 無可用 body 時拒絕（與 `html_to_markdown` 相同錯誤字串）；程序以 exit 1 結束。

## Scope
- In scope: check required Open Graph tags; deliver `og_report.json`.
- Out of scope: do not fetch `og:image`, do not modify HTML, do not use Twitter tags as fallback.

## Parameters
- `--profile website|article`（預設 `website`）— 決定必填標籤集合與 `og:type` 期望值。

## Notes
- Python 3.11+ standard library only in this draft.
- `og:image` presence is checked only; the image is never fetched.
