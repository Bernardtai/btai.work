# llms_txt_check — planning draft

本資料夾為 workflow `llms_txt_check` 的第一版規劃草稿，僅供 planning 階段使用，不建置、不部署、不進 evaluating。

## 範圍
- 本機處理 `llms.txt`（Markdown）。
- 不連線、不登入、不取代 Agent 撰寫或決策。
- 主輸出為 `llms_report.json`；非法輸入寫入 `reject.json`。

## 執行
```bash
python3 llms_txt_check.py --input llms.txt --output-dir .
```

建置閘道（`testing.md` 案例）：
```bash
python3 llms_txt_check.py --sample-build --repo-root /path/to/AI-BTAI
```

## 設定
- Python 3.10+。
- 第一版草稿使用標準庫即可執行。

## 檔案
- `llms_txt_check.py`：讀取 `llms.txt`，在 approach 樣本路徑輸出指紋報告；空檔或不可用輸入寫入 `reject.json`。