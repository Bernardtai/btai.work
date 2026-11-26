# json_canonicalize 草稿

規劃階段草稿，僅供後續 building 前參考。

## 執行

```bash
python canonicalize.py input.json --output-dir ./out --indent 2
```

輸出：

- `canonical.json`：穩定鍵序 JSON。
- `canonical_report.md`：Markdown 摘要報告。

## 語言規則

`--lang auto|en|zh`；auto 時若 JSON 字串內容含 CJK 則用 zh，否則用 en。

## 範圍

- 僅讀取單一 JSON。
- 僅做穩定鍵序輸出。
- 不做 schema 驗證、不合併多檔、不改寫語意。
