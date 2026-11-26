# shipment_open_qty draft

## 用途
依 approach-direction 契約處理 `input.json`，計算出貨未交數量，交付 `shipment_qty.json`，並輸出 Markdown 摘要。

## 執行
```bash
python3 shipment_open_qty.py --input input.json --output shipment_qty.json
```

樣本建置（對照 `testing.md`）：
```bash
python3 shipment_open_qty.py --sample-build
```

## 環境
- Python 3.11+
- 僅使用標準庫：`json`, `pathlib`, `decimal`, `argparse`
- 不連線、不登入、不呼叫外部服務。

## 輸入
`input.json` 至少包含 `shipments` 陣列；每列需有 `ordered_qty` 與 `shipped_qty`。可選 `shipment_id`, `item_code`, `language`, `as_of`。

## 輸出
- `shipment_qty.json`：每列 `open_qty = ordered_qty - shipped_qty`，並含 `row_count` 與 `total_open_qty`。
- `shipment_open_qty_summary.md`：依語言政策輸出人類可讀摘要。

## 語言政策
若輸入有 `language` 則優先使用；否則依資料文字欄位偵測主要語言，輸出對應標題與欄位說明，不寫死單一語言。
