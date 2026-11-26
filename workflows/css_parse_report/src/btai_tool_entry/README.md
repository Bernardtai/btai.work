# css_parse_report

依 approach-direction 契約處理 `styles.css`，交付 `css_parse_report.json`；輸入為空或不可用時寫入 `reject.json`。

## Setup

```bash
pip install tinycss2
```

## Run

```bash
python3 parse_css_report.py --input path/to/styles.css --output-dir ./out
python3 parse_css_report.py --sample-build --repo-root /path/to/AI-BTAI
```

## Outputs

- `css_parse_report.json` — `schema`、`input_bytes`、`input_sha256`、`ok`（樣本閘道）或完整 AST 摘要（一般執行）
- `reject.json` — 輸入不可用時（`ok: false`，`error` 說明原因）

## Notes

- 僅本機確定性處理；不連線、不登入。
- `invalid_input`：空檔或非可用位元組時拒絕並寫入 `reject.json`。