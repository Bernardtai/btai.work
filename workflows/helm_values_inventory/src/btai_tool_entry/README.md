# helm_values_inventory 第一版草稿

## 執行
1. `python3 -m venv .venv`
2. `source .venv/bin/activate`
3. `pip install pyyaml`
4. `python helm_values_inventory.py --input /path/to/values.yaml --output helm_values_inventory.json`

## 範圍
- 僅本機讀取 values.yaml，輸出 `helm_values_inventory.json`。
- 不連線、不登入、不取代 Agent 撰寫或決策。
- 不渲染 chart，也不把葉節點的值抄進報告。

## 範例建置
`python helm_values_inventory.py --sample-build`（於倉庫根目錄或加 `--repo-root`）。

## 欄位來源
- `leaves`：YAML 葉節點路徑與 `type`。
- `leaf_count`：與 `leaves` 列數相同。
- 非法或空白輸入：寫入 `reject.json`（`ok: false`）。