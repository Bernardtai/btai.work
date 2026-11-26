# diagnostic_normalize 工作草稿

## 執行
```bash
python diagnostic_normalize.py --input input.json --output diagnostics.json
python diagnostic_normalize.py --sample-build
```

## 設定
- 無外部依賴，使用 Python 標準庫。
- 輸入需符合 `input.schema.json`。
- 輸出為 `diagnostics.json`，並符合 `diagnostics.schema.json`。

## 語言規則
報告、欄位說明與警示文字依「資料內容語言」與「使用者語言」決定；若不明確，使用 en。

## 資料來源
`summary.total` 來自 `records` 長度；`summary.counts` 來自正規化後 severity 彙總；`diagnostics[].id` 來自 `record.id` 或序號；`diagnostics[].message` 來自 `record.message` 正規化。
