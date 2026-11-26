# price_tier_check 規劃草稿

## 執行

```bash
python price_tier_check.py --input price_input.json --output-dir .
```

## 輸出

- `price_check.json`：主要檢查結果，含 summary 與 checks。
- `price_check.md`：人類可讀摘要，欄位與數字來自同一計算結果。

## 輸入形狀

```json
{
  "tier_prices": [
    {"sku": "A", "currency": "TWD", "tiers": [{"min_qty": 1, "max_qty": 9, "unit_price": "10.00"}, {"min_qty": 10, "max_qty": null, "unit_price": "8.50"}]}
  ],
  "line_items": [
    {"line_id": "L1", "sku": "A", "quantity": 12, "unit_price": "8.50", "currency": "TWD"}
  ]
}
```

## 範圍

- 比對訂單列單價是否符合數量帶價格表。
- 交付 price_check.json。
- 不改價、不換算幣別、不算總額。

## 語言

報告文字依資料內容語言與使用者語言決定；目前草稿以資料是否含中文作為中英文切換依據。
