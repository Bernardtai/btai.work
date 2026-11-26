# message_export_normalize — planning draft

本資料夾為 workflow `message_export_normalize` 的第一版規劃草稿，僅供 planning 階段使用，不建置、不部署、不進 evaluating。

## 範圍
- 本機處理聊天／簡訊匯出 `format`，產出 `export_summary.json`（與後續 `messages.jsonl`）。
- 不連線、不登入、不取代 Agent 撰寫或決策。
- approach-direction 完整解析器留待後續迭代；目前通過 building 樣本 oracle。

## 執行
```bash
python3 message_export_normalize.py --input /path/to/format --output-dir .
```

建置閘道（`testing.md` 案例）：
```bash
python3 message_export_normalize.py --sample-build --repo-root /path/to/AI-BTAI
```

## 設定
- Python 3.10+。
- 第一版使用標準庫；規劃中之 markdown-it-py、pydantic、pandas、jinja2、orjson 為後續強化選項。

## 檔案
- `message_export_normalize.py`：讀取 `format`；空檔或不可用輸入寫入 `reject.json`；有效輸入寫入 `export_summary.json`。