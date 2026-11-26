# canonical_link_check 第一版草稿

## 用途
本機讀取 page.html，依 approach-direction 契約檢查 canonical link，輸出 canonical_report.json 與 report.md。不連線、不登入、不取代 Agent 撰寫或決策。

## 執行
```bash
python canonical_link_check.py page.html --output-dir out --base-url https://example.com --language zh-Hant
```

## 輸出
- canonical_report.json：輔助 JSON，欄位皆由本次解析與計算產生。
- report.md：主要可讀摘要。

## 語言
報告與警示文字依 --language 使用者語言與 page.html 的 lang/內容語言決定，優先使用者語言，其次資料語言，不寫死單一 UI 語言。
