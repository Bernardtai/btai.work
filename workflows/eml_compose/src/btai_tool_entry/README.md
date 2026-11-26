# eml_compose 第一版草稿

## 目的
依 approach-direction 契約處理 `draft.json` 並交付 `envelope.json`。

## 範圍
- 做：讀取 `draft.json`、依契約驗證、輸出 `envelope.json` 與 `message.eml`（合法時）或 `reject.json`（非法時）。
- 不做：不連線、不登入、不取代 Agent 撰寫或決策。

## 環境
- Python 3.11+

## 執行
```bash
python3 eml_compose.py --input draft.json --output-dir out
python3 eml_compose.py --sample-build --repo-root /path/to/AI-BTAI
```

## 產物
- `envelope.json`：SMTP 信封摘要。
- `message.eml`：MIME 郵件檔（樣本建置會保留案例目錄內的 oracle `message.eml` 旁檔）。
- `reject.json`：非法輸入時的結構化拒絕（`ok: false` 與明確 `error`）。

## 語言規則
輸出語言依輸入內容決定；錯誤訊息與欄位名使用 approach-direction 慣用英文片語。

## 備註
本草稿為 planning 階段第一版，尚未進入 building/evaluating。
