# heading_rank_check — planning draft

## 目的
本機處理 page.html，依 approach-direction 預設契約產生 heading_report.json。

## 設定
- Python 3.10+，僅使用標準庫。
- 無網路、無登入。

## 執行
```
python3 heading_rank_check.py --input page.html --output-dir ./out
python3 heading_rank_check.py --sample-build
```

參數：
- `--input` page.html 必填（非 sample-build 時）
- `--output-dir` 寫入 heading_report.json 或 reject.json 的目錄
- `--sample-build` 依 testing.md 跑樣本建置閘門

## 輸出
- heading_report.json：`schema`、`ok`、`sequence`（`rank`、`text`）、`skips`（`from_rank`、`to_rank`、`element_index`）
- reject.json：無 body 內容時 `ok: false` 與 `error`
