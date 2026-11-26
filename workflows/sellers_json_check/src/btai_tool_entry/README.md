# sellers_json_check — 規劃草稿

本資料夾為 workflow `sellers_json_check` 的第一版規劃草稿，僅供 planning 階段使用。

## 範圍
- 本機處理 `sellers.json`，輸出 `sellers_report.json`。
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 執行
```bash
python3 sellers_json_check.py --input sellers.json --output-dir .
python3 sellers_json_check.py --sample-build --repo-root /path/to/AI-BTAI
```

非法輸入時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## 檔案
- `sellers_json_check.py`：讀取並驗證 `sellers.json`，輸出 `sellers_report.json` 或 `reject.json`。