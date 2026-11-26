# feed_autodiscovery_check planning draft

## Setup
- Python 3.10+
- No external dependencies

## Run
```bash
python feed_autodiscovery_check.py --input path/to/page.html --output-dir planning/work/feed_autodiscovery_check/out
python feed_autodiscovery_check.py --sample-build
```

## Outputs
- `feed_link_report.json` — approach-direction 契約（`schema`、`ok`、`links` 含 `type`、`href`、`title`）
- `reject.json` — 無可用 body 內容時（`ok: false` 與明確 `error`）

## Scope
Local file transformation only. No network, no login, no agent decision replacement.
This folder is planning/work draft only; not building/evaluating.