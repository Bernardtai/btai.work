# oembed_check 第一版草稿

## 目的
依 approach-direction 契約在本機處理 `oembed.json`，並交付 `oembed_report.json`。此草稿只做規劃階段，不進 building/evaluating。

## 執行方式

```bash
python oembed_check.py oembed.json .
```

會讀取本機 `oembed.json`，輸出：

- `oembed_report.json`：輔助 JSON 報告，欄位皆由輸入計算而來。
- `oembed_report.md`：主要 Markdown 報告。

## 設定

- Python 3.11+。
- 無網路需求、無登入、無外部 API。
- 不取代 Agent 撰寫或決策。

## 語言規則

報告語言由輸入資料的 `language`、`lang` 或 `locale` 欄位優先決定；其次使用者環境語言；最後 fallback。不得寫死單一 UI 語言。

## 資料來源

所有報告數字、欄位與清單皆來自 `oembed.json` 的解析與計算：

- `valid`：required 欄位驗證。
- `missing_required`：缺少的 required keys。
- `present_optional`、`optional_count`：optional key 掃描。
- `field_types`：JSON 型別檢查。
- `input_keys`：輸入物件 keys。
