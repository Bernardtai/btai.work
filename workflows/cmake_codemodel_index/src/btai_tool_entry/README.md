# cmake_codemodel_index 草稿

## 執行
python3 main.py --input input.json --output cmake_codemodel_index.json
python3 main.py --sample-build

## 輸入
- input.json：須含 `schema`（`cmake_codemodel_index/1`）與 `rows` 陣列。

## 輸出
- cmake_codemodel_index.json：驗證通過時寫入 `schema`、`ok`、`row_count`（或 approach sample 指紋欄位）。
- reject.json：非法 `schema` 等拒絕時寫入 `error` 與 `ok: false`。

## 備註
本草稿僅在本機做決定性轉換，不連線、不登入、不取代 Agent 撰寫或決策。