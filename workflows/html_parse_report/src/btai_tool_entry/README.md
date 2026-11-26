# html_parse_report

依 approach-direction 契約處理 `page.html`，交付 `html_parse_report.json`；無可用 body 內容時寫入 `reject.json`。

## Setup

僅使用標準函式庫（`html.parser`），無額外依賴。

## Run

```bash
python3 html_parse_report.py --input path/to/page.html --output-dir ./out
python3 html_parse_report.py --sample-build --repo-root /path/to/AI-BTAI
```

## Outputs

- `html_parse_report.json` — `schema`、`input_bytes`、`input_sha256`、`ok`
- `reject.json` — 輸入不可用時（`ok: false`，`error` 說明原因）

## Notes

- 僅本機確定性處理；不連線、不登入。
- `invalid_input`：`page.html` 無 `<body>` 或 body 無可轉換內容時拒