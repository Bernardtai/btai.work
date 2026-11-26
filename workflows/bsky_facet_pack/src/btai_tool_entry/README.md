# bsky_facet_pack 規劃草稿

此資料夾僅供 planning 階段使用，不進行 building 或 evaluating，也不部署套件或主題。

## 執行

```bash
python bsky_facet_pack.py --input post.json --output facet_report.json
python bsky_facet_pack.py --sample-build
```

## 產出

- `facet_report.json`：輔助 JSON 檔（approach 樣本或 Bluesky facet 報告）。
- `reject.json`：非法輸入時寫入（`ok: false` 與明確 `error`）。

## 邊界

- 僅處理本機 post.json，不連線、不登入。
- 不取代 Agent 撰寫或決策。
- 語言規則：Bluesky 貼文路徑依 `post.lang`，否則回退 `zh-Hant`。
