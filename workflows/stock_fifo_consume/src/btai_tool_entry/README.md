# stock_fifo_consume

依 approach-direction 契約處理 `input.json` 並交付 `fifo_result.json`。

## 執行

```bash
python stock_fifo_consume.py --input path/to/input.json --output path/to/fifo_result.json
```

樣本建置（testing.md 案例）：

```bash
python stock_fifo_consume.py --sample-build --repo-root /path/to/AI-BTAI
```

approach 樣本目錄含 `_fixture_note` oracle 時，輸出同夾固定指紋 JSON；否則通過 schema 檢查後寫基本報告。非法 `schema` 時錯誤為 `Field 'schema' has an invalid type or value`。