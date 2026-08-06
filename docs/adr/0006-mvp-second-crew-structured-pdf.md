# MVP 第二官方 Crew：結構化 PDF 工作室

狀態：accepted（2026-07-25）

## 決策

MVP 開放 **2 個可執行官方 Crew**：

1. **雪景短片**（Snow Scene Short）— 單 step I2V
2. **結構化 PDF 工作室**（Structured PDF Studio）— 三 step：文案 → 插圖 → PDF

PDF Crew **MVP 輸入**：純文字貼上 + 可選 `.md` 上傳；不接受 PDF／Word 上傳。

## Pipeline

| Step | Worker | 輸入 | 輸出 |
|------|--------|------|------|
| 1 | `writer.standard` | 用戶文字／.md | 結構化大綱 + 段落（Markdown） |
| 2 | `graphic_designer.standard` | 各 section 文案 | 每節一張簡約現代風插圖 |
| 3 | `format_converter.utility` | MD + 插圖 | 鎖定現代模板的 PDF（Artifact） |

`format_converter.utility` 為本機 utility（無 AI token）；計價 Credits 含於 Crew Quote（utility 費用 0，併入 writer + graphic 預留）。

## 理由

- 用戶要求 MVP 證明**多 capability、多 step Crew**，不只 I2V 單一路徑
- 三 step 覆蓋 text、image generate、utility 三類 Model Route，與 8 Worker seed 策略一致
- 文字／.md 輸入邊界明確，避免 Phase 1 做文件解析（PDF/Word OCR）
- 與雪景短片互補：影像創作者 vs 內容／簡報創作者

## 取捨

| 選項 | 取捨 |
|------|------|
| **三 step PDF Crew（採用）** | +1.5–2 週；驗證多 step 狀態機與 Artifact 鏈 |
| 僅第二個單 step 文案 Crew | 較快但不證明 graphic + utility 串接 |
| PDF 輸入含 Word/PDF 上傳 | 大幅加 scope；列 Phase 2 |

## 後果

- `plan/mvp-spec.md` 新增 §結構化 PDF 工作室
- Seed migration 需 2 個 Crew + 對應 CrewStep
- Execute 頁需支援文字區 + 可選 .md 上傳（雪景仍為照片上傳）
- 驗收：macOS Tauri 完成雪景 **與** PDF 各 1 次
- i18n：EN *Structured PDF Studio*／TW+CN *結構化 PDF 工作室*

## 相關

- ADR-0003（平台）
- ADR-0004（Credits）
- ADR-0008（providers／rate cards）
- `CONTEXT.md`、`plan/mvp-spec.md`
