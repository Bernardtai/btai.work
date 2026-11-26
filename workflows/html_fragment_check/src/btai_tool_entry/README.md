# html_fragment_check planning draft

## Scope
- in_scope: 依 approach-direction 契約處理 page.html 並交付 fragment_report.json。
- in_scope: 交付 fragment_report.json
- out_of_scope: 不連線
- out_of_scope: 不登入
- out_of_scope: 不取代 Agent 撰寫或決策。

## Setup
python -m venv .venv
. .venv/bin/activate
pip install beautifulsoup4 lxml

## Run
python html_fragment_check.py path/to/page.html --output-dir out --lang zh

Primary output: out/fragment_report.md
Auxiliary JSON: out/fragment_report.json

## Notes
This is planning draft only. Do not build or evaluate. Language selection uses explicit --lang, then html lang, then data content. All summary counts and warnings are computed from the supplied page.html.
