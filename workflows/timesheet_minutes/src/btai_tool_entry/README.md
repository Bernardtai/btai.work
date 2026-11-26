# timesheet_minutes 第一版草稿

此草稿位於 planning/work/timesheet_minutes/，僅為規劃階段。

## 執行環境
Python 3.11+，無外部套件。

## 用法
python3 timesheet_minutes.py --input clocks.json --output-dir out
可選 --lang zh 或 en。

## 輸入
clocks.json 可以是 list 或 {'entries':[...], 'language':'...'}。每筆需 start/end ISO 8601。

## 輸出
out/timesheet.json 輔助 JSON；out/timesheet_summary.md 主要 Markdown 摘要。

## 範圍
只依打卡起迄計算整分鐘並列出重疊。不算薪、不做法定工時解釋。