# html_install_links_check — 規劃階段草稿

## 用途
依 approach-direction 契約離線處理單一 `page.html`，檢查 `<link rel="manifest">` 與 `<link rel="icon">`，交付 `install_links_report.json`。

## 執行
```bash
python3 main.py --input page.html --output-dir out
```

驗收樣本建置（對照 `planning/ideas/workflows/html_install_links_check/testing.md`）：
```bash
python3 main.py --sample-build
```

## 產物
- `install_links_report.json` — `schema`、`ok`、`manifest_href`、`icon_hrefs`、`missing`（規則見 approach-direction）。
- `reject.json` — 無可用 body 內容時（`ok: false` 與明確 `error`）。

## 限制
- 不連線、不登入、不開啟被指向的檔案、不取代 Agent 撰寫或決策。
- 僅處理本機輸入檔案。

## 注意
本檔為規劃階段第一版草稿，尚未交付可簽章執行的 btai-tool。