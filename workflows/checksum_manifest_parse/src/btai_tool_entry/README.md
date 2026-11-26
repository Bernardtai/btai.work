# checksum_manifest_parse

## Scope
- 解析 SHA256SUMS 為檔名與雜湊列。
- 交付 checksum_manifest_parse.json
- 不重算雜湊
- 不讀清單外檔案。

## Setup
Python 3.11+，無第三方依賴。

## Run
python parse_checksum_manifest.py --input SHA256SUMS --output-dir out

或：
python parse_checksum_manifest.py --input SHA256SUMS --output out/checksum_manifest_parse.json

## Outputs
- checksum_manifest_parse.json：結構化 rows，含 line_number、filename、sha256、raw_line、status。
- checksum_manifest_parse.md：人類可讀摘要，欄位與警示以中性資料鍵呈現。

## Language
報告與欄位說明依資料內容語言與使用者語言決定；程式僅使用中性欄位鍵，不寫死單一 UI 語言。

## Notes
僅讀取 --input 指定的 SHA256SUMS，不讀取清單外檔案，不重算雜湊。
