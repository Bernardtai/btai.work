# kustomization_file_inventory 第一版草稿

## 執行
1. `python3 -m venv .venv`
2. `source .venv/bin/activate`
3. `pip install pyyaml`
4. `python kustomization_file_inventory.py --input /path/to/kustomization.yaml --output kustomization_file_inventory.json`

## 範圍
- 僅本機讀取 kustomization.yaml，輸出 `kustomization_file_inventory.json`。
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 範例建置
`python kustomization_file_inventory.py --sample-build`（於倉庫根目錄或加 `--repo-root`）。

## 欄位來源
- `entries`：kustomization 欄位中宣告的檔案路徑與存在性檢查。
- `counts`：依 `kind` 彙整的項目數。
- JSON 內的 `input_bytes`、`input_sha256` 皆來自輸入位元組，不得寫死樣本數字。
- 非法或空白輸入：寫入 `reject.json`（`ok: false`）。