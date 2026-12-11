# markdown_wikilink_resolve_check — planning draft

## Setup
Python 3.11+；目前規劃草案僅使用標準函式庫，不安裝外部套件。

## Run
```bash
python3 planning/work/markdown_wikilink_resolve_check/markdown_wikilink_resolve_check.py --input data/documents/markdown_wikilink_resolve_check/file_list.json --output-dir data/work/markdown_wikilink_resolve_check --link-extension .md --case-sensitive false
```

## Notes
- 此為 planning/work 草案，不進入 building/evaluating。
- 既有 data/work/markdown_wikilink_resolve_check/markdown_wikilink_resolve_check.py 應以增量方式更新，不要假設舊產物已完成。
- 輸出包含輔助 wikilink_resolve_report.json 與 markdown 摘要。
- 報告與警示文字依使用者語言與資料內容語言決定。
