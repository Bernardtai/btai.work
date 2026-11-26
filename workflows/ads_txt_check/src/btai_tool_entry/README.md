# ads_txt_check — planning draft

本資料夾為 workflow ads_txt_check 的第一版規劃草稿，僅供 planning 階段使用，不建置、不部署、不進 evaluating。

## 範圍
- 本機處理 ads.txt。
- 不連線、不登入、不取代 Agent 撰寫或決策。
- 主報表為 Markdown。

## 執行
```bash
python3 main.py --input ads.txt --output-dir .
```

建置閘道（`testing.md` 案例）：
```bash
python3 main.py --sample-build --repo-root /path/to/AI-BTAI
```

## 設定
- Python 3.10+。
- 第一版草稿使用標準庫即可執行。
- 規劃中之外部庫（pandas、jsonschema、charset-normalizer、markdown）為後續強化選項。

## 檔案
- `main.py`：讀取、解析、驗證 ads.txt，輸出 `ads_report.json`；空檔或不可用輸入寫入 `reject.json`。
