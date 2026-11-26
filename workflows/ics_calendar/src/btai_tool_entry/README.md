# ics_calendar workflow draft

## 範圍
- 由事件 JSON 產生 .ics。
- 交付 calendar.ics
- 不推斷與會者。

## 執行
```bash
python generate_ics.py --input events.json --output calendar.ics
```

## 輸入
`events.json` 可為事件陣列，或 `{ "events": [...] }`。每筆事件需有 `uid`、`summary`、`dtstart`；`dtend` 可選。

## 輸出
`calendar.ics`，UTF-8 與 CRLF，含 VCALENDAR/VEVENT。

## 語言規則
UI 訊息與警示依使用者語言輸出；事件文字（summary、description、location）保留資料內容語言，不翻譯。

## 備註
本階段僅規劃草稿，不進 building/evaluating。
