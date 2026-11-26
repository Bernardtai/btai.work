# receipt_category_sum

依 approach-direction 契約處理 `input.json`，輸出 `receipt_category_sum.json` 或 `reject.json`。

## 執行

```bash
python main.py --input input.json --output receipt_category_sum.json
```

## 樣本建置（testing.md）

```bash
python main.py --sample-build
```

## 輸出

- `receipt_category_sum.json`：輔助 JSON 交付物
- `reject.json`：驗證失敗時（`ok: false` 與明確 `error`）

## 備註

- 僅本機規劃工作流；不連線、不登入、不取代 Agent 撰寫或決策。
- 樣本目錄 oracle（`_fixture_note`）用於 house building 指紋比對。