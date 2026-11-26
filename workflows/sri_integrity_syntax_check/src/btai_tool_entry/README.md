# sri_integrity_syntax_check — planning draft

## 目的
本機處理 page.html，檢查 `script[src]` 與 `link[rel=stylesheet][href]` 上 `integrity` 屬性的語法與摘要長度，交付 `sri_report.json`。

## 設定
- Python 3.10+，僅使用標準庫。
- 無網路、無登入。

## 執行
```
python3 sri_integrity_syntax_check.py --input page.html --output-dir ./out
python3 sri_integrity_syntax_check.py --sample-build
```

參數：
- `--input` page.html 必填（非 sample-build 時）
- `--output-dir` 寫入 sri_report.json 或 reject.json 的目錄
- `--sample-build` 依 testing.md 跑樣本建置閘門

## 輸出
- `sri_report.json`：`schema`、`ok`、`items`（`element_index`、`tag`、`algorithms`、`ok`、`errors`）
- `reject.json`：無 `<body>` 時 `ok: false` 與 `error`

## 契約摘要
- 每個 integrity token 須為 `演算法-base64`（`sha256`／`sha384`／`sha512`）。
- 有 `integrity` 須同時有 `crossorigin`（`anonymous` 或 `use-credentials`）。
- 不重算雜湊、不抓 CDN。