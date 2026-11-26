# avro_schema_canonicalize 草稿

## 目的
依 approach-direction 契約處理 `schema.avsc`，產生 `schema.canonical.json` 與 Markdown 摘要報告。

## 執行環境
- Python 3.11+
- 可選：`pip install jsonschema` 以啟用結構驗證

## 執行
```bash
python canonicalize.py --input schema.avsc --output schema.canonical.json --report report.md
```

## 參數
- `--input`：必填，`schema.avsc` 路徑
- `--output`：選填，預設 `schema.canonical.json`
- `--report`：選填，預設 `report.md`
- `--rules`：選填，正規化規則 JSON
- `--lang`：選填，`auto` 或 BCP-47 語言碼

## 語言政策
報告、欄位說明與警示依「使用者語言」與「資料內容語言」決定；`--lang auto` 時由 schema 內 doc/name/namespace 字元與關鍵詞推斷，不硬編碼單一語言。

## 輸出欄位來源
所有輸出欄位皆來自本次輸入解析與正規化計算，不寫死樣本值。
