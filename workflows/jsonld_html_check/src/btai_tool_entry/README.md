# jsonld_html_check — 規劃階段草稿

## 用途
依 approach-direction 契約離線處理單一 `page.html`，從 `script type=application/ld+json` 檢查指定 schema.org `@type` 必填欄位，交付 `jsonld_report.json`。

## 執行
```bash
python3 main.py --input page.html --output-dir out
```

可選 `--type Article|BlogPosting|NewsArticle|BreadcrumbList|FAQPage|Organization|WebSite|Product|Event|Recipe`（預設 `Article`）。

驗收樣本建置（對照 `planning/ideas/workflows/jsonld_html_check/testing.md`）：
```bash
python3 main.py --sample-build
```

## 產物
- `jsonld_report.json` — `schema`、`type`、`ok`、`blocks`（`index`、`types`、`missing`、`parse_error`）。
- `reject.json` — 無可用 body 內容時（`ok: false` 與明確 `error`）。

## 限制
- 不連線、不登入、不產生 JSON-LD、不驗證整個 schema.org、不含 `VideoObject`。
- `@graph` 只展開一層；僅處理本機輸入檔案。

## 注意
本檔為規劃階段第一版草稿，尚未交付可簽章執行的 btai-tool。