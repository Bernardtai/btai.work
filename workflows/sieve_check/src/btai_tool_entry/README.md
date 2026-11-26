# sieve_check 第一版草稿

## 執行
python sieve_check.py --input /path/to/filter.sieve --output-dir .

驗收樣本（testing.md）：

```bash
python sieve_check.py --sample-build
```

## 輸出
- sieve_report.json（輔助 JSON，主要交付資料）
- sieve_report.md（人類可讀摘要）

## 範圍
- 依 approach-direction 契約處理 filter.sieve 並交付 sieve_report.json。
- 交付 sieve_report.json
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 語言
報告與警示依資料內容語言與使用者語言決定；可用 --user-language 指定。
