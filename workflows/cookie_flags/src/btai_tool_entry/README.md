# cookie_flags planning draft

## 範圍
- 報告 Set-Cookie 缺少的旗標。
- 交付 cookie_report.json。

## 不做
- 不套用任何瀏覽器設定或伺服器設定。

## 輸入
- `cookies.json`：包含 Set-Cookie 字串陣列，或含 `cookies` 陣列之物件。

## 執行
```bash
python cookie_flags_planner.py --input cookies.json --output cookie_report.json
python cookie_flags_planner.py --sample-build --repo-root /path/to/AI-BTAI
```

## 產出
- `cookie_report.json`：缺旗標明細（`schema` = `cookie_flags/1`）。
- 非法輸入時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## 語言規則
報告文字依使用者語言與資料內容語言決定，不寫死單一 UI 語言。

## 備註
此為 planning 階段草稿，尚未進 building 或 evaluating。
