# twitter_card_tags_check — 規劃階段草稿

## 用途
依 approach-direction 契約離線處理單一 `page.html`，檢查 Twitter Card（`twitter:*`）必填標籤，交付 `twitter_card_report.json`。

## 執行
```bash
python3 main.py --input page.html --output-dir out
```

可選 `--card summary|summary_large_image|player|app`（預設 `summary`），用來比對 `twitter:card` 與各卡片類型的必填欄位。

驗收樣本建置（對照 `planning/ideas/workflows/twitter_card_tags_check/testing.md`）：
```bash
python3 main.py --sample-build
```

## 產物
- `twitter_card_report.json` — `schema`、`card`、`ok`、`required`、`missing`、`present`（規則見 approach-direction）。
- `reject.json` — 無可用 body 內容時（`ok: false` 與明確 `error`）。

## 限制
- 不連線、不登入、不用 `og:*` 補缺、不取代 Agent 撰寫或決策。
- 僅處理本機輸入檔案。

## 注意
本檔為規劃階段第一版草稿，尚未交付可簽章執行的 btai-tool。