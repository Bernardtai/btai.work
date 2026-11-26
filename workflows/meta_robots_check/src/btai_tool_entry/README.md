# meta_robots_check planning draft

## Setup
- Python 3.10+
- No external dependencies

## Run
```bash
python meta_robots_check.py --input path/to/page.html --output-dir planning/work/meta_robots_check/out
python meta_robots_check.py --sample-build
```

## Outputs
- `meta_robots_report.json` — approach-direction 契約（`schema`、`directives`、`unknown`、`conflicts`、`errors`）
- `reject.json` — 無可用 body 內容時（`ok: false` 與明確 `error`）

## Scope
Local file transformation only. No network, no login, no agent decision replacement.
This folder is planning/work draft only; not building/evaluating.
