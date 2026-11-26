# addr_list_parse

## Setup
Python 3.11+；無第三方套件。

## Run
python parse_addr_list.py --input addresses.txt --output-dir .

## Output
成功時寫入 `addresses.json`（頂層陣列：單筆 `{display_name, address, local_part, domain, valid, error}` 或群組 `{group_name, members[]}`）與 `summary.json`（`valid_count`、`invalid_count`、`group_count`）。輸入不可用時寫入 `reject.json`（`ok: false` 與 `error`）。

## Sample build
```bash
python parse_addr_list.py --sample-build
```

## Scope
拆解 RFC 5322 header-style 地址字串為結構化 JSON；不查 MX、不驗證網域可收信。

## Language
CLI 訊息依使用者語言輸出；資料值、欄位說明與報告文字依輸入資料語言與使用者語言決定，不硬編碼單一 UI 語言。
