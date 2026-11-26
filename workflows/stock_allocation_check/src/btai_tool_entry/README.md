# stock_allocation_check 第一版草稿

## 範圍
- 依 approach-direction 契約處理 page.html 並交付 allocation_check.json。
- 交付 allocation_check.json。

## 不做
- 不連線
- 不登入
- 不取代 Agent 撰寫或決策。

## 執行
python main.py --input page.html --output allocation_check.json --locale zh-TW

參數：
- --input：page.html 路徑，必填。
- --output：allocation_check.json 路徑，必填。
- --locale：可選使用者語言，例如 zh-TW；未提供時依 page.html 內容語言決定訊息語言。

## 依賴
- Python 3.10+
- 僅使用標準庫；jsonschema 為後續嚴格驗證選項。

## 語言規則
- JSON key 固定英文。
- 值、欄位說明、警示與摘要依 page.html 資料內容語言與使用者語言決定。
- 使用者語言優先；未提供時用資料內容語言；無法判定時回退英文。
- 不得寫死單一 UI 語言。

## 輸出
allocation_check.json 由 main.py 依 page.html 計算產生，數字與欄位不寫死樣本值。
