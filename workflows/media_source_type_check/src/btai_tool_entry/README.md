# media_source_type_check

本工作流依 approach-direction 契約處理 page.html，並輸出 media_source_report.json。

## 執行

1. 無外部依賴（stdlib `html.parser`）。
2. 執行：`python3 media_source_type_check.py --input page.html --output-dir ./out`
3. 樣本建置：`python3 media_source_type_check.py --sample-build`

## 範圍

- 處理 page.html 並交付 media_source_report.json。
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 輸出欄位

- `schema`：`media_source_type_check/1`
- `ok`：所有 `video` / `audio` 底下 `source` 的 `src` 與 `type`（凍結 MIME 清單）皆合格
- `items`：`element_index`、`type`、`ok`、`errors`
