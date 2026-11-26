# version_catalog_read 工作流草稿

這是 planning 階段的第一版草稿，尚未進入 building 或 evaluating。

## 設定
- 需要 Python 3.11+（內建 tomllib）。
- 無需安裝第三方套件。

## 執行
```bash
python main.py --input libs.versions.toml --output version_catalog_read.json
python main.py --sample-build
```

## 產物
- `version_catalog_read.json`：依 approach-direction 契約正規化的版本目錄。
- 非法或空白輸入時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## 範圍提醒
不連線、不登入、不取代 Agent 撰寫或決策。
