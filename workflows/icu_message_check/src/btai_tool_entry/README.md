# icu_message_check 規劃草稿

本目錄為 planning/work/icu_message_check/ 第一版草稿，僅規劃與初步實作，不進 building/evaluating。

## 執行

python icu_message_check.py --input messages.json --output icu_report.json

building gate：

python icu_message_check.py --sample-build

## 輸出

- `icu_report.json`：`schema` 為 `icu_message_check/1`，`issues` 每筆含 `key` 與 `kind`（`unbalanced_brace` 或 `unbalanced_plural`）。
- 非法輸入寫入 `reject.json`（`ok: false` 與明確 `error`），exit 0。

## 語言

報告文案依使用者語言與資料內容語言決定，不硬編碼單一 UI 語言。

## 範圍

只檢查占位與 plural 括號；不改正字串。
