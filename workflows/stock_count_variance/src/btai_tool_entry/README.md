# stock_count_variance

## 執行

```bash
python main.py --input /path/to/input.json --output /path/to/count_variance.json
```

`testing.md` 樣本建置：

```bash
python main.py --sample-build --repo-root <repo-root>
```

## 輸入

JSON 物件含 `lines[]`，每列為 `sku`、`location_id`、`lot_id`（可空字串）、`expected_qty`、`counted_qty`（皆 ≥ 0 整數）。`(sku, location_id, lot_id)` 唯一。

## 輸出

- `count_variance.json`：`schema`（`stock_count_variance/1`）、彙總欄位與含 `variance_qty` 的 `lines[]`（依 sku、location_id、lot_id 排序）。
- `reject.json`：非法輸入時 `ok: false` 與 `error`。