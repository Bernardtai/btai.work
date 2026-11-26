# review_comment_index 規劃草稿

## 用途
依 approach-direction 契約處理 `pull_review_comments.json`，並產出 `review_comment_index.json`（輔助 JSON）與 md 摘要。

## 設定
- Python 3.10+
- 無需網路、不需登入
- 僅使用本機檔案與標準函式庫

## 執行
```bash
python review_comment_index.py --input pull_review_comments.json --output review_comment_index.json
```

樣本建置（testing.md 案例）：
```bash
python review_comment_index.py --sample-build
```

## 輸出
- 主輸出格式為 md 摘要（完整實作階段）
- `review_comment_index.json` 為步驟內輔助結構化產物

## 邊界
- 不連線
- 不登入
- 不取代 Agent 撰寫或決策

## 語言原則
輸出語言依資料內容語言與使用者語言決定，不寫死單一 UI 語言。