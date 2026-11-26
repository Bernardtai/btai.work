# markdown_fragment_link_check 第一版草稿

## 目的
讀取單一 `doc.md`，以 GitHub 風格 slugger 驗證同檔 `[text](#fragment)` 是否存在，包含重複標題 `-1` 規則。

## 範圍
- 只讀單一 `doc.md`。
- 只檢查同檔 fragment。
- 不修改原始連結。
- 產出 `fragment_link_report.json`，並可另產 Markdown 摘要。

## 執行方式
```bash
python3 planning/work/markdown_fragment_link_check/markdown_fragment_link_check.py --input path/to/doc.md --output-dir out/
```

## 輸出
- `out/fragment_link_report.json`
- `out/fragment_link_report.md`

## 環境
Python 3.11+。第一版草稿為自包含實作，不要求額外套件；正式版可改用規劃中的 markdown-it-py、python-slugify、orjson。
