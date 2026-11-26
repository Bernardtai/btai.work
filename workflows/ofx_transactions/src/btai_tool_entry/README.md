# ofx_transactions — planning 草稿

此目錄為 planning 階段第一版草稿，僅供後續 building/evaluating 參考；尚未交付可簽章執行的 btai-tool。

## 範圍
- in_scope：OFX 已入帳交易表格。 / 交付 transactions.csv / 輸出 transactions.csv
- out_of_scope：不分類 / 交易分類

## 安裝
僅用標準庫；無額外 pip 依賴。

## 執行
```bash
python ofx_transactions.py --input stmt.ofx --output transactions.csv
python ofx_transactions.py --sample-build
```

## 輸出欄位與來源
- posted ← STMTTRN/DTPOSTED（YYYYMMDD）
- amount ← STMTTRN/TRNAMT
- name ← STMTTRN/NAME

## 語言規則
不得寫死單一 UI 語言。CSV 欄名維持機器可讀 canonical；md 摘要、欄位說明、警示文字依資料內容語言與使用者語言（user_language）決定。

## 不做
不做交易分類。
