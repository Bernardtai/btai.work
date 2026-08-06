# 官方 Crew 市場 Scorecard（2026-08-02）

> **角色**：btai.work 官方 Crew 產品研究與品質  
> **範圍**：唯讀程式碼／第一方來源核實；本文件為研究產出  
> **存取日**：2026-08-02  
> **禁止聲明**：不得將「LLM 無工具之知識綜合」稱為 live web search；不得把 prompt 內「preserve face／identity」當成產品保證。

---

## 1. 執行摘要

| 排名 | Idea | 綜合分（/100） | 建議發布階段 | 一句話 |
|------|------|----------------|--------------|--------|
| 1 | **Editable Business Proposal** | 86 | Stage B（conditional） | DOCX 主輸出 + PDF reference；真正可編輯＝OOXML |
| 2 | **Snow Scene Short** | 81 | Stage B（conditional） | 首尾幀 I2V 480p～5s；BGM 依賴 video_processor |
| 3 | **Idea-to-Video 5s Concept** | 76 | Stage C（gated） | 文字→brief/shot→style frame→I2V；**非**純 T2V |
| 4 | Structured Illustrated PDF Studio | 84* | Stage A′（既有 MVP #2） | 已 GO prototype；與 #1 互補（PDF 定稿 vs DOCX 編輯） |
| 5 | Social Post Pack | 71 | Stage C | writer + designer 圖文組 |
| 6 | Photo Restyle → Size Pack | 69 | Stage B/C | image_editor + image_converter |
| 7 | Mobile Wallpaper + Outpaint Set | 67 | Stage C | designer + extender + converter |
| 8 | QA-Polished Brief Pack | 64 | Stage C | writer + quality_inspector + assembler |
| 9 | Brand Visual Draft | 61 | Stage C/D | writer + designer（catalog stub） |
| 10 | Honest Knowledge Brief（無 live search） | 55 | Stage D | researcher + writer；**明示非網搜** |

\* #4 綜合分高於 #3，但依委託「必含並排序」將 Editable／Snow／Idea-to-Video 固定為 **#1–#3**；#4 起依適配度排序。

**Day-1 `runtime_ready` allowlist（seed 實證，2026-08-02）**：  
`researcher.junior/senior`、`writer.mid`、`text_normalizer`、`transcript_cleaner`、`quality_inspector`、`document_assembler`、`animator.mid.seedance-2.0-fast`、`graphic_designer.junior`、`image_editor.mid`、`image_converter`、`image_extender`（共 12）。  
**明確不在 allowlist**：`video_processor.utility.local`（`executable` 但非 `runtime_ready`）、`video_generator.junior.seedance-2.0-mini`（無 `runtime_ready`）。

---

## 2. 證據基線（repo + 第一方）

| 來源 | 用途 | 存取 |
|------|------|------|
| `CONTEXT.md` | MVP 2 官方 Crew、Credits、runtime 閘門 | 2026-08-02 |
| `plan/worker-catalog.json` | Workers／crews／abilities／`runtime_ready` | 2026-08-02 |
| `plan/prototype-snow-scene.md` | 雪景 v5 GO、PSNR、已知限制 | 2026-08-02 |
| `plan/prototype-pdf-crew.md` | PDF 三 step GO | 2026-08-02 |
| `docs/adr/0006` / `0007` | PDF Crew；雪景 mute+BGM via video_processor | 2026-08-02 |
| `worker/src/skills/runtime-capabilities.ts` | skill readiness 真相 | 2026-08-02 |
| `worker/src/skills/handlers/docx-from-markdown.ts` | DOCX OOXML（段落／標題／清單／圖） | 2026-08-02 |
| `worker/src/media/m2-gate.md` | Workers 內 ffmpeg.wasm **FAIL** | 2026-08-02 |
| [Runware Seedance 2.0 Fast](https://runware.ai/docs/models/bytedance-seedance-2-0-fast) | `frameImages` first/last；`duration` 4–15（default 5）；`resolution` 480p\|720p；**無 face-lock SLA** | 2026-08-02 |
| Vitest（無外部費用） | `document-formats`／`runtime-conformance`／`worker-context`／`resolve-worker-ref` → **21 PASS** | 2026-08-02 |

**本輪未呼叫**：付費 Runware／OpenRouter live generation。

---

## 3. 評分尺規（各 idea 共用）

| 維度 | 權重 | 5 = | 1 = |
|------|------|-----|-----|
| Demo wow | 15% | 一眼懂、可分享 | 工具感、難 demo |
| Runtime fit | 20% | 全 step `runtime_ready` | 依賴非 ready／container 未綁 |
| 可編輯性／成品價值 | 15% | 用戶可再編輯主產物 | 僅靜態位圖／不可改文字 |
| 多 Worker 展演 | 10% | ≥3 異質 capability | 單 step |
| 成本可控 | 10% | Quote ceiling 可測、低張數／≤5s | 無上限圖／長片 |
| 可測性 | 10% | 自動 byte／MIME／結構 + rubric | 僅主觀 |
| 安全／IP | 10% | 權利清楚、無高風險 biometric | 需人臉鎖定／未授權 likeness |
| Run-only 適合度 | 10% | Markets 一鍵 Execute | 需大量 Grill／自建 |

---

## 4. Top 10 Scorecards

### #1 Editable Business Proposal — 86／Stage B

| 欄位 | 內容 |
|------|------|
| **Outcome** | 可下載、可再編輯的商業提案 **DOCX（主輸出）** + **PDF reference（唯讀對照）**；含標題結構、正文、可選插圖。 |
| **Target user** | 顧問／創業者／斜槓接案者；需交客戶可改稿的提案，而非「只能看的 PDF」。 |
| **Inputs** | 文字貼上或 `.md`（產品目標／受眾／報價要點）；語系 en／zh-TW／zh-CN。 |
| **Outputs** | `proposal.docx`（OOXML）；`proposal.pdf`（reference）；中間 `outline.md`、section 插圖。 |
| **Worker／skill steps** | 1 `writer.mid.*` → Markdown 大綱與章節；2 `graphic_designer.junior.*` → 封面／節圖（限張）；3 `document_assembler` `output_format=docx` + `embed_images`；4（同 assembler 或第二 assemble）`output_format=pdf` reference。 |
| **Artifact R／W** | R: `user_input`；W: `outline.md` → `illus-*.png` → `proposal.docx`＋`proposal.pdf`。 |
| **可編輯性** | **真正 editable**＝DOCX 內原生文字／段落樣式／嵌入圖可在 Word／LibreOffice／Google Docs 再開編輯。**PDF 不是 editable source。** 現況 handler：標題／H1–H3／段落／清單／JPEG|PNG 嵌入；**尚無 `w:tbl` 表格**；無完整 `word/styles.xml`（依內建樣式名）。 |
| **Demo wow** | 高：「下載後直接改報價表／段落」——但表格未就緒時 demo 須避開「複雜報價表」話術。 |
| **需求** | 對齊 ADR-0006 多 step；輸出契約升級為 DOCX-primary；catalog 文案須修正「docx 尚非 runtime_ready」與 `runtime-capabilities` 不一致。 |
| **Runtime fit** | writer／designer／assembler **皆 Day-1 ready**；DOCX MIME 單元測試通過（PK ZIP + `word/document.xml` + media）。 |
| **成本** | 中：文案 tokens + N 張 Seedream（建議 cap 封面+≤4 節圖）+ 2× assemble job；Quote ceiling 可 bake。 |
| **可測性** | 高：ZIP／OOXML 結構、關鍵字抽樣、PDF `%PDF`；跨應用 smoke（人工）。 |
| **安全／IP** | 中低：用戶自有文案；插圖避免商標／名人；無 biometric。 |
| **Run-only** | 高：固定模板提案適合 Markets 一鍵。 |
| **Blockers** | 表格 OOXML；跨 Word／LO／GDocs smoke 未跑；尚無 `official.*` crew id；catalog description 過時。 |
| **發布階段** | **B**：mock E2E + 結構 gate 後可 beta；表格／styles 完整化 → A。 |

---

### #2 Snow Scene Short — 81／Stage B

| 欄位 | 內容 |
|------|------|
| **Outcome** | 單張照片 → **約 5 秒、480p** 雪景氛圍 MP4：動態飄雪、人物肢體或環境動態、**平台 BGM**（非模型原聲）。 |
| **Target user** | 個人內容創作者／社群貼文；「一張紀念照變冬日短片」。 |
| **Inputs** | JPG／PNG／WebP 照片；平台 BGM `platform/snow/music.mp3`（源自 `design/snow/music.mp3`）。 |
| **Outputs** | 最終 MP4（視覺 + BGM）；中間：vision 概念、end-scene PNG、silent I2V。 |
| **Worker／skill steps** | Catalog 黑盒於 `animator.mid.seedance-2.0-fast` internal：vision（Kimi）→ Seedream end-scene → Seedance **frameImages** first=原圖 last=end-scene → **`skill.video.process` mux_audio**（`video_processor`）。 |
| **Artifact R／W** | R: user photo + platform BGM；W: end-scene → silent mp4 → muxed mp4。 |
| **可編輯性** | 低（成品影音）；用戶可換圖重跑。 |
| **Demo wow** | 極高（MVP 旗艦敘事）。 |
| **需求** | CONTEXT／prototype：動態雪非 overlay；有人則反應、無人則環境；I2V 靜音 + BGM（ADR-0007）。 |
| **Runtime fit** | I2V 鏈：animator **`runtime_ready: true`**。BGM：**`video_processor` 非 runtime_ready**（M2 gate FAIL；需 Container／`VIDEO_PROCESSOR_HTTP_URL`）。Prototype v5 **未跑 mux**。 |
| **成本** | 中高：vision + 1× pro 圖 + ≤5s video + 1 mux job；試用約 2 次雪景額度（CONTEXT）。 |
| **可測性** | 中：ffprobe 時長／解析度／音軌；PSNR first/last（prototype ≥15／≥12）；人工雪動態 rubric。**Face lock 不可自動 PASS。** |
| **安全／IP** | 高注意：用戶人像 likeness／同意；官方文件**不保證 face lock**；禁止行銷「鎖臉」「face lock」。第三人臉、名人、未成年需政策拒絕或明示風險。 |
| **Run-only** | 極高（官方 `official.snow-scene-short` `executable: true`）。 |
| **Blockers** | ① video_processor 未 ready → 無可靠 BGM 成品路徑；② face／identity 僅 prompt 意圖；③ 10 張素材僅 2 張完整 v5；④ 真人臉可能觸發上游安全策略（第三方敘事；Runware 文件未提供 lock SLA）。 |
| **發布階段** | **B**：可宣告「視覺 I2V beta」；含 BGM 的完整官方體驗 → 待 video_processor production bind。Mask-based strict identity → **follow-up（非本階段）**。 |
| **Follow-up（明示）** | Mask-based／biometric strict version：**不**建議作為 production 依賴；列研究 follow-up only。 |

---

### #3 Idea-to-Video 5s Concept — 76／Stage C

| 欄位 | 內容 |
|------|------|
| **Outcome** | 一句 idea → **brief + shot plan** → **style frame（靜圖）** → **I2V 5s／480p** 概念短片。證明「多 Worker 協作」，**不是**純 T2V。 |
| **Target user** | 導演／廣告概念／創作者驗證「這個 idea 動起來長怎樣」。 |
| **Inputs** | 短文字 idea（+ 可選參考圖）；語言三語。 |
| **Outputs** | `brief.json`／`shot_plan.md`；`style_frame.png`；`concept_5s.mp4`（可選 silent 或後續 mux）。 |
| **Worker／skill steps** | 1 `writer.mid`（或 QI 僅審、不寫）→ brief + shot plan schema；2 `graphic_designer.junior` → style frame；3 `animator.mid.seedance-2.0-fast` → **I2V**（frameImages：style 作 first；可選 last＝變體 end frame）。**禁止**預設走未 ready 的 `video_generator` 純 T2V 當官方路徑。 |
| **Artifact R／W** | R: `user_input`（+ optional image）；W: brief → style_frame → mp4。 |
| **可編輯性** | 中：brief／shot plan 可給用戶改後重跑；影音本身低。 |
| **Demo wow** | 高（「一句話變 5 秒概念片」）。 |
| **需求** | Storyboard schema、motion prompt、continuity（首幀≈style）、技術 MP4 gate。 |
| **Runtime fit** | writer + designer + animator **ready**。可選 BGM → **video_processor blocker**。無已發布 `official.idea-to-video`。 |
| **成本** | 中：文案 + 1–2 圖 + 5s I2V；低於雪景（無 vision+pro end-scene 黑盒也可簡化）。 |
| **可測性** | 中高：schema JSON；PNG；MP4 ftyp／duration／480p；人工 continuity rubric。 |
| **安全／IP** | 中：虛構角色優先；真人參考同雪景政策。 |
| **Run-only** | 中高：需穩定 schema；Grill 可少問。 |
| **Blockers** | 無官方 recipe／catalog publish；storyboard 契約未定；若要求 BGM → video_processor；若誤用純 T2V → 偏離產品定義。 |
| **發布階段** | **C**：先 mock E2E 三 step + 靜音 MP4；BGM 與 Markets 文案誠實後再升 B。 |

---

### #4 Structured Illustrated PDF Studio — 84／Stage A′（既有）

| 欄位 | 內容 |
|------|------|
| **Outcome** | 文字／.md → 插圖 PDF（封面 + header/footer 模板）。 |
| **Target user** | 需要「可分享定稿」的創作者（非再編輯源）。 |
| **I／O** | In: text／md；Out: `output.pdf` + 中間 md／png。 |
| **Steps** | writer → graphic_designer → `document_assembler` PDF（`official.structured-pdf-studio`）。 |
| **可編輯性** | 低（PDF）；preserve-md 模式可保原文。 |
| **Runtime fit** | 三 Worker ready；prototype GO 6/6。 |
| **成本** | 隨插圖張數；需 Quote ceiling。 |
| **Blockers** | 與 #1 定位需分清（PDF 定稿 vs DOCX 編輯）；勿稱 PDF 為 editable。 |
| **階段** | 維持可執行官方；行銷誠實「定稿 PDF」。 |

---

### #5 Social Post Pack — 71／Stage C

| 欄位 | 內容 |
|------|------|
| **Outcome** | 一組社群文案 + 配圖（image_set）。 |
| **Target** | 個人品牌／小店。 |
| **Steps** | writer → graphic_designer（catalog `official.social-post-pack` 現 `executable: false`）。 |
| **Runtime fit** | 兩 Worker ready；缺 assembler／尺寸正規化可加 `image_converter`。 |
| **成本** | 中（多圖）。 |
| **安全** | 商標／名人梗。 |
| **Blockers** | 未 executable；輸出尺寸規格未鎖。 |
| **階段** | C。 |

---

### #6 Photo Restyle → Size Pack — 69／Stage B/C

| 欄位 | 內容 |
|------|------|
| **Outcome** | 上傳圖 → 風格化（I2I）→ 多尺寸 PNG。 |
| **Steps** | `image_editor.mid.riverflow` → `image_converter`（fit／crop）。 |
| **Runtime fit** | 兩者 ready。 |
| **Demo wow** | 中高。 |
| **可編輯性** | 低。 |
| **安全** | 人像／風格侵權。 |
| **Blockers** | 官方 crew 未定義；live I2I 付費樣本需批准。 |
| **階段** | B/C。 |

---

### #7 Mobile Wallpaper + Outpaint Set — 67／Stage C

| 欄位 | 內容 |
|------|------|
| **Outcome** | 主題壁紙 + 直式 outpaint（如 1440×2560）。 |
| **Steps** | graphic_designer → `image_extender` → 可選 converter。 |
| **Runtime fit** | 皆 ready。 |
| **成本** | 中。 |
| **Blockers** | 無 official id；HITL append 敘事需產品化。 |
| **階段** | C。 |

---

### #8 QA-Polished Brief Pack — 64／Stage C

| 欄位 | 內容 |
|------|------|
| **Outcome** | 短 brief → QI 檢查清單 → DOCX／PDF。 |
| **Steps** | writer → `quality_inspector` → assembler。 |
| **Runtime fit** | ready。 |
| **Demo wow** | 中（品質敘事）。 |
| **注意** | QI ≠ 文案作者（capability 分離已在 planner 強調）。 |
| **階段** | C。 |

---

### #9 Brand Visual Draft — 61／Stage C/D

| 欄位 | 內容 |
|------|------|
| **Outcome** | 品牌關鍵字 → 視覺草稿圖組。 |
| **Steps** | writer（prompt 方向）→ designer；catalog stub `executable: false`。 |
| **風險** | 用戶以為「完整 VI 系統」→ 行銷須降級為 draft。 |
| **階段** | C/D。 |

---

### #10 Honest Knowledge Brief（無 live web search）— 55／Stage D

| 欄位 | 內容 |
|------|------|
| **Outcome** | 主題知識結構 brief（Markdown／PDF）；**明示：模型知識綜合，非即時網搜**。 |
| **Steps** | `researcher.*` → writer → 可選 assembler。 |
| **Runtime fit** | researcher／writer ready；`official.research-brief` 現 `executable: false`。 |
| **絕對禁止** | UI／三語文案稱「即時上網搜尋／live web search」（無搜尋工具 binding）。 |
| **階段** | D（或永不當「搜尋」產品）。 |

---

## 5. 跨 idea 風險與誠實行銷

| 主題 | 允許說法 | 禁止說法 |
|------|----------|----------|
| 雪景身份 | 「盡量保持構圖與氛圍；結果因模型而異」 | 「face lock／保證同一張臉」 |
| DOCX | 「可在 Word 等編輯文字與圖」 | 「完整複雜樣式／任意表格（未實作前）」 |
| PDF | 「定稿分享」 | 「可編輯源檔」 |
| Idea-to-Video | 「style frame → I2V 概念短片」 | 「純文字一鍵電影級 T2V」 |
| Research | 「結構化整理與撰寫」 | 「即時網搜／抓網頁」 |
| BGM | 「平台後製配樂（runtime 就緒後）」 | 「模型原生配樂保證」 |

---

## 6. 建議優先序（產品）

1. **修齊 #1 Editable Proposal**：表格 OOXML + 跨應用 smoke + catalog 誠實 + 新 official crew。  
2. **打通 #2 Snow BGM**：production bind `video_processor`（非 wasm）；否則 Markets 只能承諾 silent 或 defer。  
3. **規格化 #3 Idea-to-Video**：storyboard schema + 官方 recipe；預設靜音；BGM 可選。  
4. 其餘 #5–#9 作 Edit Crew／Assistant 範例，勿與 MVP 兩官方搶注意力。  
5. #10 僅在文案完全誠實時考慮。

---

## 7. 唯讀驗證指令（可重跑、無付費 API）

```bash
# catalog readiness spot-check
node -e "/* see research session: video_processor.runtime_ready !== true */"

npx vitest run \
  worker/src/skills/handlers/document-formats.test.ts \
  worker/src/skills/runtime-conformance.test.ts \
  worker/src/planner/worker-context.test.ts \
  worker/src/catalog/resolve-worker-ref.test.ts
# → 21 passed（2026-08-02）
```

---

## 8. 參考連結（第一方）

- Runware Seedance 2.0 Fast：https://runware.ai/docs/models/bytedance-seedance-2-0-fast（frameImages、duration、resolution；無 identity lock 條款）  
- 品質閘門任務文件：`docs/tasks/official-crew-quality-gates-2026-08-02.md`
