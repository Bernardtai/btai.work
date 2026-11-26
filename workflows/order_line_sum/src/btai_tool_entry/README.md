# order_line_sum 第一版草稿

狀態：planning/work/order_line_sum/，尚未 building／evaluating。

## 執行方式

```bash
python order_line_sum.py --input orders.json --output-dir out
```

或直接指定輸出檔：

```bash
python order_line_sum.py --input orders.json --output out/order_totals.csv
```

## 設定

- Python 3.11+。
- 無外部套件依賴。
- 輸入：`orders.json`。
- 輸出：`order_totals.csv`，欄位為 `order_id,currency,line_count,qty_sum,amount_minor_sum`。
- 非法輸入寫入 `reject.json`（exit 0）；見 `planning/ideas/approach-direction.md` 訂單區共通契約。

## 範圍

- 彙總訂單明細列的金額與數量。
- 交付 `order_totals.csv`。
- 不算稅、不核對聲明總額、不算運費。

## 語言規則

報告、欄位說明與警示文字依使用者語言與資料內容語言決定，不寫死單一 UI 語言；CSV 欄位識別碼保持穩定英文。

## 備註

本檔案為規劃階段草稿，尚未進入 building 或 evaluating。