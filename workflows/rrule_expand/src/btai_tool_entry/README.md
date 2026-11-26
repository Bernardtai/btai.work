# rrule_expand 第一版草稿

規劃階段用途：依 request.json 的 RRULE + DTSTART 展開發生時刻，套用 cap，交付 occurrences.json（輔助）與 Markdown 報告（主要）。

## Setup
python -m venv .venv
. .venv/bin/activate
pip install python-dateutil

## Run
python rrule_expand.py request.example.json --output-dir out

Sample build (house gate + oracle diff):
```bash
uv run --project packages/btai-core python planning/work/rrule_expand/rrule_expand.py --sample-build
```

## Outputs
- out/report.md：主要 Markdown 發生時刻表
- out/occurrences.json：輔助 JSON

## Language policy
報告標籤與警示依使用者語言與資料內容語言決定；可由 request.json 的 labels/language/locale 覆寫，不得寫死單一 UI 語言。

## Scope
只展開 RRULE 發生時刻；不產 ics。
