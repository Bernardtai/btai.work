# regex_try 工作流草稿

## 執行方式
1. 準備 request.json，格式如下：
   {
     "pattern": "your_regex",
     "strings": ["sample1", "sample2"],
     "max_total_length": 10000,
     "reject_redos": true
   }
2. 建置閘門：`python main.py --input request.json --output matches.json`
3. 樣本回歸：`python main.py --sample-build`
4. 輸出 `matches.json`（`schema`: `regex_try/1`，每個字串的 `spans` 為 `[start, end]` 列表）

## 設定
- 需 Python 3.8+
- 依賴：標準庫（re, json, sys, os）
- 可選：jsonschema 用於更嚴謹驗證（未使用於此草稿）

## 語言規則
報告與欄位說明依資料內容語言與使用者語言（request.json 的 locale）動態決定；本草稿預設輸出英文，待後續實作補充多語言。
