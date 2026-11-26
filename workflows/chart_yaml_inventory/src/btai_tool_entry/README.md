# chart_yaml_inventory 第一版草稿

## 執行
1. `python3 -m venv .venv`
2. `source .venv/bin/activate`
3. `pip install pyyaml`
4. `python chart_yaml_inventory.py --input /path/to/Chart.yaml --output chart_yaml_inventory.json`

可選 `--language <lang>` 作為人類可讀輸出的語言提示；JSON 鍵固定不變。

## 範圍
- 僅本機讀取 Chart.yaml，輸出 chart_yaml_inventory.json。
- 不連線、不登入、不取代 Agent 撰寫或決策。
- 本輪為 planning 草稿，不進 building/evaluating。

## 範例建置
`python chart_yaml_inventory.py --sample-build`（於倉庫根目錄或加 `--repo-root`）。

## 欄位來源
- `api_version`、`name`、`version`、`app_version`：取自 Chart.yaml。
- `dependencies`：`{name, version, repository, condition}` 列表；重複依賴名稱時退出碼 2。
- 非法或空白輸入：寫入 `reject.json`（`ok: false`）。
