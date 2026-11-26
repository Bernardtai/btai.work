# pymdown_snippet_expand planning draft

## Setup

- Python 3.11+
- 僅使用標準函式庫

## Run

```bash
python3 planning/work/pymdown_snippet_expand/pymdown_snippet_expand.py <input.md> --output-dir <out_dir> --base-path <base_dir>
```

## Output

- `expanded.md`：主要交付物
- `snippet_report.json`：若有缺失檔或循環時的輔助報告

## Scope notes

- 僅做離線 snippet 展開
- 不抓取 URL snippet
- 不執行遠端下載
