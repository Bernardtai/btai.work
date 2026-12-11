# text_metrics — planning 草稿

此目錄為 planning 階段第一版草稿，僅供後續 building/evaluating 參考；尚未交付可簽章執行的 btai-tool。

## 範圍
- in_scope：文字統計與閱讀時間 / 交付 `metrics.json`
- out_of_scope：不摘要

## 安裝
Python 3.10+，僅標準庫。

## 執行
```bash
python text_metrics.py --input article.txt --output metrics.json
python text_metrics.py --sample-build
```

## 計數規則（對齊 `planning/ideas/workflows/text_metrics/plan.md`）
- `characters`：輸入全文長度（含換行）。
- `words`：空白切分的 token 數，且**含有中日韓表意文字**的 token 再各加 1（與 sample oracle 一致）。
- `reading_time_minutes`：`max(1, ceil(words / 200))`。
- `formula`：固定字串 `200 words per minute`。

## 非法輸入
若檔案不存在、為空或僅空白，在 `--output reject.json` 時寫入 `{"ok": false, "error": "Input file is empty or not usable"}` 並以 exit 0 結束。

## 不做
不做摘要或改寫原文。