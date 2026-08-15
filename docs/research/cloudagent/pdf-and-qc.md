# 文件產出與 QC：現況與 Cloudflare-first 強化

> 研究日：2026-08-14  
> 主計畫：[changeworker.md](./changeworker.md) · **執行 SSOT：** [final-approach.md](./final-approach.md)  
> 本檔只談 **PDF／DOCX 組裝（產出）** 與 **Quality Inspector**；不重複職級價表。  
> **讀入**（掃描 vs born-digital、xlsx parse-not-OCR、toMarkdown vs vision、`.xls`／PPTX）完整矩陣見 [final-approach.md](./final-approach.md) **§4**。本檔 §5 僅摘要 Document Intelligence；細節以 final-approach 為準。

---

## 1. 今日文件怎麼做出來（程式事實）

文件不是「一個 LLM 直接吐 PDF」。平台拆成 **LLM 寫手 →（可選）T2I → 本地組裝員**。組裝員 **沒有模型**。

### 1.1 本地組裝（Lane A）

| 項目 | 位置 |
|------|------|
| Worker | `document_assembler.utility.local`（roster #8；`worker_kind: local_tool`） |
| Route | `tool.document_assembler`；`bindings: []`；`logical_model_id: null` |
| Credits | `tool.document_assembler.per_job` ＝ **10 Credits／job**（flat；非 token） |
| Skills | `worker/src/skills/handlers/docx-from-markdown.ts`、`pdf-from-markdown.ts`、`pdf-illustrated.ts` |
| Manifest | `worker/src/skills/document-manifest.ts` |

行為：Markdown → OOXML DOCX 或 `%PDF`；可選嵌入 PNG／JPEG。**不呼叫 OpenRouter／Runware／Workers AI。** Cloudflare-first **不改這一步。**

`official.document-intelligence` 也是本地抽取（`worker/src/providers/document-intelligence-pipeline.ts`），註解寫明 *Always local — no paid provider path*。已有可選 `env.AI.toMarkdown`（`worker/src/attachments/to-markdown-adapter.ts`），但 `wrangler.jsonc` 的 `ATTACHMENT_TO_MARKDOWN=off` 且 **尚未綁 `AI`**。

### 1.2 官方文件 Crew（catalog steps vs live pipeline 不一致）

| Crew | Catalog steps（`plan/worker-catalog.json`） | Live pipeline 實際打的模型 |
|------|---------------------------------------------|---------------------------|
| `official.structured-pdf-studio` | 1 `writer.mid.gemini-3.5-flash-lite` 2 `graphic_designer.junior.seedream-5.0-lite` 3 assembler | `proposal-pipeline.ts`：**優先 RW `deepseek:v4@flash`**，否則 OR Gemini；圖 Seedream lite；組裝 DOCX。**不 emit PDF**（`pdf_reference_emitted: false`） |
| `official.structured-illustrated-pdf` | writer Gemini → Seedream ×N → assembler PDF | `illustrated-pdf-pipeline.ts`：同樣 **RW DeepSeek 優先**；`assembleManifestToPdf` |
| `official.qa-polished-brief-pack` | writer Gemini → `quality_inspector.junior.deepseek-v4-flash` → assembler | `qa-brief-pipeline.ts`：RW DeepSeek 優先；OR 時 writer＝Gemini、QI＝DeepSeek 0731 |
| `official.research-brief` | `researcher.junior.deepseek-v4-flash` → writer Gemini | `knowledge-brief-pipeline.ts`：RW DeepSeek 優先；OR researcher＝DeepSeek、writer＝Gemini。**非 live search** |

這是延遲的主因之一：catalog 寫 OpenRouter Gemini，live 為躲 region-403 **硬編碼 Runware DeepSeek**，完全繞過 `bindings[].priority` 與 `pickPreferredBinding`。

Lane B 一般文字（`execute/dispatch.ts`）才走 catalog bindings，且 **`pickPreferredBinding` 硬偏好 OpenRouter**（見主計畫）。官方 Crew 多數走 **專用 pipeline**，不走 Lane B。

### 1.3 無圖 vs 有圖（CONTEXT 不變式）

- 無圖 PDF／DOCX＝writer → assembler。
- 有圖＝writer → designer → assembler。
- 需插圖但 designer 不健康 → **capability gap／Grill**；**禁止**靜默降成純文字。
- 影像失敗 → 先問用戶；**禁止**靜默付費 recovery。

---

## 2. 改完之後文件應長怎樣

```
用戶 brief
    │
    ▼ Writer（Lane B / pipeline 改讀 catalog）
    │   primary: workers-ai @cf/zai-org/glm-4.7-flash
    │   （官方換 worker_id，見 model-tier-mapping.md）
    │   Artifact: outline.md / draft.md
    │
    ├─（可選）Quality Inspector  ── 見 §4
    │
    ├─（若 contract 要圖）graphic_designer Seedream  ← 仍 Runware
    │     禁止改打 FLUX 除非用戶選了 FLUX SKU
    │
    ▼ document_assembler.utility.local     ← 仍本地
          DOCX 或 PDF bytes → R2
```

| 步驟 | 改 CF？ | 原因 |
|------|---------|------|
| Writer／researcher 文字 | **是** | 延遲主因；`@cf/` glm-4.7-flash 夠用 |
| QI checklist | **是** | 同；可加 Llama Guard 前置 |
| T2I 插圖 | **否**（官方） | 無 Seedream `@cf/`；FLUX schnell 僅 preview SKU |
| I2V | **否** | 無 hosted T2V／I2V |
| Assembler／OCR-born-digital extract | **否** | local_tool |
| `toMarkdown` 強化掃描件 | **可選** | 開 `ATTACHMENT_TO_MARKDOWN` + `env.AI`；不取代 assembler |

### 2.1 Pipeline 必須改讀 catalog（比加 adapter 更急）

目標介面（實作階段）：

1. 從 Quote snapshot `allowed_bindings`（已 geo-filter）依 **priority 升序** 試。
2. `provider === 'workers-ai'` → `env.AI.run(provider_model_id, { messages, max_tokens, ... })`。
3. 否則既有 OpenRouter／Runware text adapter。
4. 同 logical model 才 fallback；403／region → 下一 binding；耗盡 → `WORKER_GEO_UNAVAILABLE`。
5. **刪除** pipeline 內寫死的 `RUNWARE_WRITER_MODEL` / `OPENROUTER_WRITER_MODEL` 當 primary（可留 test fixture）。

涉及檔：

- `worker/src/providers/proposal-pipeline.ts`
- `worker/src/providers/illustrated-pdf-pipeline.ts`
- `worker/src/providers/qa-brief-pipeline.ts`
- `worker/src/providers/knowledge-brief-pipeline.ts`
- `worker/src/providers/idea-to-video-pipeline.ts`（僅 brief／shot plan）
- `worker/src/providers/social-post-pipeline.ts`、`brand-visual-pipeline.ts`（文字段）

官方 Crew 改 `worker_id` 必須走 ADR-0011／0012 Launch Standard：新 sample、semantic gate、preview lineage、lifecycle-check。**不可**只改 pipeline 卻讓 catalog 仍寫 Gemini。

### 2.2 Assembler 強化（非推論）

可做、與 CF 無關：

- DOCX 表格（現況 writer prompt 禁止 table，因 OOXML 無 native tables）
- PDF reference 與 DOCX 同源（產品已承諾「尚未 emit」）
- 插圖 cap 維持 `ILLUSTRATED_PDF_IMAGE_CAP`

Preview／upscale：**不要**在 assembler 裡呼叫 FLUX。若要「先 schnell 預覽再 Seedream 定稿」，必須是 **兩個 designer step + HITL**，新 Quote。

---

## 3. QC 今日怎麼做

### 3.1 產品 QC（Crew 內 Quality Inspector）

Worker：`quality_inspector.junior.deepseek-v4-flash`（Mr Ben）

- Bindings：OR DeepSeek 0731 p1（$0.14/$0.28）+ RW `deepseek:v4@flash` p2
- Rate：`text.junior.input/output`（23.33 / 46.67 Credits／1k）
- `geo_profile.asia_safe: true`
- `base_prompt`：結構化缺陷、checklist、不要扮演作家改寫
- `official_crews: []` 但 **被** `official.qa-polished-brief-pack` step 2 引用

`qa-brief-pipeline.ts` 契約：

- Writer 產出 brief（Goal／Audience／Requirements／…）
- QI **另一次**模型呼叫；必備標題：`# QA Checklist`、Verdict `PASS|PASS_WITH_GAPS|FAIL`、Coverage、Facts vs Assumptions、Contradictions、Sensitivity／IP、Fix suggestions
- `assertChecklistShape` 缺 heading 就丟 `QA_BRIEF_CHECKLIST_MISSING`
- **禁止** QI 整篇重寫
- 打包進同一 DOCX

缺口：

1. Live 路徑 RW 優先時，writer 與 QI **同一 DeepSeek**，只靠 prompt 角色分離（OR 路徑才真的 Gemini vs DeepSeek）。
2. 沒有獨立 safety classifier（Llama Guard）。Sensitivity 段是同一生成模型自報。
3. 沒有 FAIL → 更強模型升級；一次打完。
4. 與 Launch Standard **語意閘**（`semantic-quality-gates.ts`）是 **發布樣本** 檢查，不是每次用戶 Task 的 QI。

### 3.2 發布 QC（官方 Crew Launch Standard）

`docs/procedures/official-crew-launch-standard.md` + ADR-0012：

- Magic-byte／MIME、DOCX OOXML、PDF `%PDF`、preview_lineage SHA
- Human rubric ≥4/5
- `npm run crew:lifecycle-check`、`crew:incident-run`

這層 **不依賴** OpenRouter。Cloudflare-first 後仍要重跑 live sample（模型變了，樣本 SHA 必變）。

### 3.3 平台內容審核 intern

`content_moderator.intern.nemotron-3.5-content-safety-free`：OR free、0 Credits。與 QI 不同職。官方付費路徑不應依賴 intern 免費額度穩定性。

---

## 4. QC 強化設計（仍是「角色＋bindings」）

**不**把 inspector 塌進 writer。維持獨立 step／獨立 worker_id。

```
draft.md
    │
    ▼ (可選) content_moderator.junior.llama-guard-3-8b     @cf/meta/llama-guard-3-8b
    │     unsafe → 明示失敗／需用戶改稿（非 silent rewrite）
    ▼ quality_inspector.junior.glm-4.7-flash              @cf/zai-org/glm-4.7-flash
    │     結構化 checklist（現況 schema 不變）
    ├─ PASS / PASS_WITH_GAPS → assembler
    └─ FAIL → quality_inspector.mid.gpt-oss-20b           @cf/openai/gpt-oss-20b
          仍只出 checklist + fix suggestions
          再 FAIL → 停，用戶編輯；禁止自動改打 Kimi
```

| 層 | Worker | `@cf/` | 何時 | Credits 量級（僅 CF） |
|----|--------|--------|------|----------------------|
| Safety | 新 junior Guard | llama-guard-3-8b | 官方 QA Crew 與用戶貼上長文 | ~80 / 5 per 1k |
| Inspector cheap | 新 junior glm-4.7-flash | glm-4.7-flash | 每次 QI step | ~10 / 67 per 1k |
| Inspector escalate | 新 mid gpt-oss-20b | gpt-oss-20b | **僅 verdict=FAIL** | ~33 / 50 per 1k |
| 現況 DeepSeek QI | 保留 | — | 用戶自選／過渡 | text.junior 卡 |

不變式：

- Escalate ＝ **另一個 Worker SKU**（用戶 Quote 時 QA Crew 應把 ceiling 含「最壞一次 escalate」或拆成可選 step）。不可執行中途插入未報價模型。
- 建議 Quote：QA Crew `max_units` 含 inspector cheap ＋ 一次 escalate 上限；未用到 escalate 則 Capture 按實際。
- Guard **不是** writer；unsafe ≠ 自動改寫。
- 禁止 region-403 時把 QI 換成 Kimi（不同 logical model）。

### 4.1 Llama Guard 接法

- `env.AI.run('@cf/meta/llama-guard-3-8b', { messages })`
- 解析 safe／unsafe + categories；對齊 QI「Sensitivity／IP」但不取代 checklist
- Meta Llama license：法務過目；不行就 **不要 Guard**，QI prompt 維持 Sensitivity 段

### 4.2 發布閘（模型更換後）

官方 Crew 換 writer／QI 後必須：

1. 重產 live sample（新 SHA）
2. `semantic-quality-gates`：DOCX headings、禁止假表格、PDF page count
3. QA checklist 樣本仍要 draft≠review（`official.qa-polished-brief-pack` 誠實點）
4. `preview_lineage.renderer` 不得變 `html_marketing_restyle`
5. lifecycle-check PASS 才保持 `executable:true`；否則 rollback

---

## 5. Document Intelligence 與 OCR

完整 per-file-type 矩陣（含「不要獨立 Cloudflare OCR 產品」、toMarkdown＝抽字／caption 不是掃描 OCR、xlsx＝parse）：[final-approach.md](./final-approach.md) §4。

| 路徑 | 現況 | CF |
|------|------|-----|
| Born-digital DOCX／PDF 抽字 | local pipeline | 可選 `AI.toMarkdown` enrich（flag） |
| 掃描 OCR | `document_ocr.junior.kimi-k2.6` **draft／executable:false** | 可 dual-bind `@cf/moonshotai/kimi-k2.6`（貴、Paid-plan、vision）當 **用戶 SKU**；官方不要預設 |
| 插圖理解（非 OCR） | 無獨立 worker | Gemma-4 / Llama-4 Scout vision 可當「看圖寫文」SKU |

官方 document-intelligence **維持 local**。開 toMarkdown 是附件 ingest 強化，不是新 official crew。

---

## 6. 測試清單（文件＋QC）

- Mock：assembler 不碰 `env.AI`；缺 AI binding 時 Lane B workers-ai → 明確 `WORKERS_AI_BINDING_MISSING`，禁止默默 OR。
- QI shape：`assertChecklistShape` 在 CF 輸出上仍通過（glm-4.7-flash 需 prompt 鎖 heading）。
- 有圖 Crew：Seedream 失敗不得改 FLUX。
- Geo：asia_primary 下 Gemini writer **不可**進官方新模板；glm-4.7-flash **可**。
- Quote：換 worker_id 後 ceiling 用新 rate card，不是舊 `text.mid` 416.67 output。
- Launch Standard：每個改綁 official crew 重跑 sample＋lifecycle-check。
