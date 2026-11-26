# openapi_required_check

檢查 OpenAPI 3.0／3.1 必填欄位；輸出 `openapi_report.json` 或 `reject.json`。

## Setup

```bash
python3 -m pip install pyyaml
```

## Run

```bash
python3 openapi_required_check.py --input path/to/openapi.yaml --output-dir ./out
python3 openapi_required_check.py --sample-build --repo-root /path/to/AI-BTAI
```

## Outputs

- `openapi_report.json` — `schema`、`version`、`ok`、`missing`、`errors`
- `reject.json` — 輸入不可用時（`ok: false`）

## Notes

- 僅本機確定性檢查；不連線、不解析網路 `$ref`。
- 可選 `--version 3.0|3.1` 在文件未標明時指定檢查設定
