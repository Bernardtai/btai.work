# telegram_entity_pack (planning draft)

## 用途
依 approach-direction 契約處理 draft.json，產出 send_body.json（輔助 JSON）與 report.md（人類可讀）。本階段僅規劃，不連線、不登入、不取代 Agent 撰寫或決策。

## 需求
- Python 3.10+
- 無第三方套件；僅標準庫 json、argparse、pathlib。

## 執行
```bash
python workflow.py --input path/to/draft.json --output path/to/send_body.json
python workflow.py --sample-build
```

## 輸出
- `send_body.json`（成功）或同目錄的 `reject.json`（拒絕）

## 注意
- 語言依 user_language 與資料內容語言決定，不硬編碼單一 UI 語言。
- 欄位來源：send_body 由 normalize_contract → build_send_body 產生；report 數字/表格由同一計算結果渲染。
- 不執行 Telegram API、不登入、不建立連線。
