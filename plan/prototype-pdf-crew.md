# Prototype：結構化 PDF 工作室（Q12d）

> 狀態：**✅ GO**（2026-07-25 — 技術驗證通過；人工驗收完成）  
> 關聯：GAP-23 ✅ 已關、GAP-03（PDF prompt + 模板初稿）、ADR-0006

---

## 目的

在 implement 前驗證 **三 step PDF pipeline** 可端到端產出鎖定現代模板的插圖 PDF，作為第二可執行官方 Crew 的 smoke test。

---

## Pipeline（3 Step）

```
用戶輸入（文字貼上 或 可選 .md）
    │
    ▼ Step 1: writer.standard
    │  解析輸入 → 結構化大綱 + 各節段落
    │  輸出 Artifact: outline.md（Markdown）
    ▼ Step 2: graphic_designer.standard
    │  依各 section 文案生成插圖
    │  輸出 Artifact: section-{n}.png × N
    ▼ Step 3: format_converter.utility（本機 utility，無 AI）
       MD + 插圖 → 鎖定現代模板 PDF
       輸出 Artifact: output.pdf
```

| Step | Worker | Model Route | Credits（標準） |
|------|--------|-------------|-----------------|
| 1 | `writer.standard` | `text.standard` | 依字數，`text_fast` |
| 2 | `graphic_designer.standard` | `image.generate.standard` | **15,000**／張 |
| 3 | `format_converter.utility` | local utility | **0** |

---

## 模板需求（鎖定簡約現代）

MVP **不做** 全雜誌級排版；採 **單一鎖定模板**：

| 元件 | 要求 |
|------|------|
| **封面頁** | 獨立設計封面：標題、副標（可選）、日期或品牌區、簡約幾何或色塊裝飾；與內頁同一現代風格 |
| **頁首（header）** | 每頁（封面除外）頂部：文件標題或 section 名稱；細線分隔；字體現代 sans |
| **頁尾（footer）** | 每頁底部：頁碼 + 品牌字樣（btai.work 或產品名）；細線分隔 |
| **內容區** | Section 標題 + 正文 + 插圖區（圖下文或圖側文）；留白充足 |
| **目錄** | MVP 可選：若 writer 產出多 section，簡易目錄頁（標題列表） |
| **用戶自訂** | ❌ 不可選主題、字體、配色 |

**風格關鍵字**（插圖 + PDF 視覺一致）：`simple modern`, `flat`, `limited palette`, `clean typography`, `generous whitespace`

**實作選型**（spike 時決定）：HTML/CSS + headless Chromium PDF，或 MD → Pandoc + 自訂 LaTeX/CSS 模板。

---

## writer / graphic_designer Prompt 初稿

### writer.standard（Step 1）

```
You are the Writer Worker for btai.work's Structured PDF Studio crew.

Given user text or markdown input, produce a structured document outline in Markdown:
- A clear title and optional subtitle
- 3–6 sections with headings (##)
- Each section: 2–4 short paragraphs suitable for illustration
- Use concise, publishable prose; match the user's language (zh-TW, zh-CN, or en)
- Output ONLY valid Markdown; no commentary outside the document
```

### graphic_designer.standard（Step 2，每 section 一次）

```
You are the Graphic Designer Worker for btai.work's Structured PDF Studio crew.

Create a simple modern illustration for the following section text.
Style: flat design, limited color palette, clean shapes, no photorealism, no text in image.
Aspect: landscape or square suitable for PDF layout.
Do not include logos, watermarks, or readable text in the image.
```

---

## Go / No-Go 準則

| 指標 | Go 門檻 | No-Go |
|------|---------|-------|
| 三 step 端到端 | **≥85%**（5 份樣本至少 4 份完整 PDF） | <85% |
| Step 1 結構 | outline.md 含標題 + 多 section 可解析 | 無法穩定產出結構 |
| Step 2 插圖 | 每 section 至少 1 張可用 PNG | 插圖失敗率 >30% |
| Step 3 PDF | 可開啟、含封面 + header/footer + 內文 + 插圖 | 排版崩潰或缺頁 |
| 模板鎖定 | 單一模板視覺一致（非雜誌級但現代完整） | 需多模板才能看 |

**決策**：✅ **GO** — GAP-23 關閉、納入 seed + Ticket 10。

---

## 最終 Workflow（驗證通過）

```
用戶輸入（文字貼上 或 .md）
    │
    ▼ Step 1: preserve mode — parse-md（無 LLM writer）
    │  或 writer.standard（short-2p / long 模式）
    │  輸出：outline.md + parsed.json
    ▼ Step 2: graphic_designer.standard
    │  封面 + 動態插圖（依 section 數）
    │  輸出：cover.png + illus-{n}.png
    ▼ Step 3: format_converter.server（seam）
       MD + 插圖 → 鎖定現代模板 PDF
       輸出：output.pdf
```

**關鍵決策**：
- **preserve mode**：直接解析 `.md` 輸入，100% 保留原文（charRatio=1.0）；跳過 writer LLM
- **動態插圖**：依 section 數自動決定插圖張數（非固定 N 張）
- **format_converter.server seam**：prototype 以 pdfkit adapter 實作；production 走 server format_converter crew

### 執行命令

```bash
# preserve mode — 短版 MD
node prototype/pdf-pipeline/run.mjs --sample=short-md

# preserve mode — 長版 MD
node prototype/pdf-pipeline/run.mjs --sample=long-md

# short-2p — 2 頁、3 張圖
node prototype/pdf-pipeline/run.mjs --sample=short-2p

# B1-long — 8 頁、7 section 插圖
node prototype/pdf-pipeline/run.mjs --sample=B1-long
```

輸出目錄：`prototype/pdf-pipeline/output/{sampleId}/`

### 已知限制

- Step 3 使用本地 pdfkit adapter，非 production server format_converter
- preserve mode 不經 writer LLM，僅適用於結構化 `.md` 輸入
- 英文 writer 模式（B1/B2）section 長度驗證較嚴，需調 prompt 或放寬門檻
- 插圖成本：15,000 Credits／張（SiliconFlow image generate）

---

## 測試矩陣（已填寫）

| # | 樣本 ID | 模式 | 頁數 | 插圖 | Credits | Step 1 | Step 2 | Step 3 | E2E | 備註 |
|---|---------|------|------|------|---------|--------|--------|--------|-----|------|
| 1 | `short-md` | preserve | 5 | 2（封面+1） | ~30K | ✅ | ✅ | ✅ | ✅ | 內容 100% 保留（hash match） |
| 2 | `long-md` | preserve | 9 | 3（封面+2） | ~45K | ✅ | ✅ | ✅ | ✅ | 8 section，內容 100% 保留 |
| 3 | `short-2p` | short-2p | 2 | 3 | ~45K | ✅ | ✅ | ✅ | ✅ | writer LLM + 2 頁精簡 |
| 4 | `B1-long` | long | 8 | 8（封面+7） | — | ✅ | ✅ | ✅ | ✅ | server format_converter seam |
| 5 | `A1` | long | — | 6 | — | ✅ | ✅ | ✅ | ✅ | 早期樣本 A #1 |
| 6 | `C1` | md | — | 4 | — | ✅ | ✅ | ✅ | ✅ | .md 上傳路徑驗證 |

**成功率** = 6/6 有效樣本 E2E OK = **100%**（≥85% 門檻 ✅）

**人工驗收**：用戶確認 preserve mode 內容完整保留、動態頁數／插圖正確、PDF 可開啟且排版正常。

---

## 樣本測試輸入

### 樣本 A（繁中 — 短段落）

```
我想做一份關於「遠距工作的晨間儀式」的簡短說明。
重點：固定起床時間、十五分鐘伸展、一杯水再開電腦。
最後提醒：週五可以稍微放鬆節奏，但不要用睡眠換效率。
```

### 樣本 B（English — short paragraph）

```
A quick guide to preparing your first indoor herb garden.
Start with basil and mint in small pots near a sunny window.
Water when the top soil feels dry; avoid overwatering.
Harvest leaves regularly so the plants stay bushy.
```

### 樣本 C（混合 — spike 用）

貼上樣本 A，另備一份 `.md` 含 `# 標題` + `## 章節` 結構，驗證 .md 上傳路徑。

**建議**：prototype 至少跑 A、B 各 2 次 + 1 次 .md（C），共 5 份計入成功率。

---

## Spike 執行備註

- 使用現有 `.env` SiliconFlow key（text + image generate）
- Step 3 無 AI 成本；以 `format-server.mjs` 模擬 `format_converter.server` seam
- 目錄：`prototype/pdf-pipeline/`（已建立）
- 產出對照 `plan/mvp-spec.md` §結構化 PDF 工作室
- **Go 結論**：2026-07-25 用戶驗收通過 → GAP-23 關閉

---

## 相關文件

| 文件 | 用途 |
|------|------|
| `docs/adr/0006-mvp-second-crew-structured-pdf.md` | 第二 Crew 決策 |
| `plan/mvp-spec.md` §結構化 PDF 工作室 | 產品規格 |
| `plan/mvp-spec-gaps.md` GAP-23 | 缺口追蹤 |
