# sellers_json_emit 第一版草稿

## 目的
依 approach-direction 契約處理 `sellers_src.json`，輸出 `sellers.json`（輔助 JSON）與 markdown 摘要。

## 檔案
- `sellers_json_emit.py`: 第一版 Python 草稿。
- `approach_contract.example.json`: approach-direction 契約範例。

## 執行
```bash
python sellers_json_emit.py --input sellers_src.json --output sellers.json
python sellers_json_emit.py --sample-build
```

非法輸入時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## 語言
警示與報告文字依 `--lang` 或資料中的 `language` 決定；未提供時會嘗試由資料內容偵測（CJK -> zh-Hant，否則 en）。

## 注意
本檔為 planning 草稿，尚未進入 building/evaluating。
