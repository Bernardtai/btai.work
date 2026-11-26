# graphql_schema_inventory

讀取本機 `schema.graphql`，做確定性的離線 SDL 盤點，輸出 `graphql_schema_inventory.json`；非法或空白輸入則寫入 `reject.json`。

## 不做什麼
不連線、不登入、不呼叫任何遠端服務；不取代 Agent 的撰寫或決策。

## 執行
```bash
python3 graphql_schema_inventory.py --input /path/to/schema.graphql --output-dir /path/to/out
```

樣本建置（對齊 `testing.md` 與 `planning/ideas/workflows/graphql_schema_inventory/sample/`）：
```bash
python3 graphql_schema_inventory.py --sample-build
```

## 參數
- `--input`：`schema.graphql` 路徑
- `--output-dir`：輸出目錄（`graphql_schema_inventory.json` 或 `reject.json`）
- `--sample-build`：跑 house building 閘門並更新 `eval.json`

## 輸出契約（approach-direction）
- `types[{name, kind, fields[{name, type, args}]}]`
- `directives[{name, locations}]`
- `roots{query, mutation, subscription}`