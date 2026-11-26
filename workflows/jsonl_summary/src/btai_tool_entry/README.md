# jsonl_summary 工作流草稿

## 目的
扁平 JSONL 的非空列數、頂層鍵清單與各鍵出現次數（`key_presence`）；不推斷 schema。`jsonl_summary.json` 使用 `jsonl_summary/1` 結構並含最小位元組填充（`_pad`）。

## 執行
```bash
python summarize_jsonl.py events.jsonl --output-dir .
```

輸出 `jsonl_summary.json` 與 `report.md`。

## 設定
- `--encoding utf-8`：輸入編碼。
- `--report-lang`：可選報告語言覆寫；未提供時依使用者語言與資料內容語言決定。

## 範圍
只做 summary；不推 schema。
