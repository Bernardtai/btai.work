# img_dimension_attrs_check planning draft

## Setup
- Python 3.10+
- No external dependencies

## Run
```bash
python3 img_dimension_attrs_check.py --input path/to/page.html --output-dir planning/work/img_dimension_attrs_check/out
python3 img_dimension_attrs_check.py --sample-build
```

## Outputs
- `img_dimension_report.json` — approach-direction 契約（`schema`、`ok`、`items`）
- `reject.json` — 無可用 body 內容時（`ok: false` 與明確 `error`）

## Scope
Local file transformation only. No network, no login, no agent decision replacement.
This folder is planning/work draft only; not building/evaluating.