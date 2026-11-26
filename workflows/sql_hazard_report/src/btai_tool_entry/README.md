# sql_hazard_report — 第一版草稿

## 設定
- Python 3.10+
- 無外部依賴

## 執行
```bash
python scan_sql.py --input script.sql --outdir out --lang zh
```

## 輸出
- out/sql_hazards.json
- out/report.html

## 範圍
- 列出 DROP / TRUNCATE / 未限定 DELETE
- 不執行 SQL

## 備註
- report.html 使用 `<link rel='stylesheet' href='https://btai.work/sheet.css'>` 與 `<main class='sheet'>`
- 語言依 --lang 與資料內容決定，不寫死單一語系
- 無圖表，故不引入 ECharts
