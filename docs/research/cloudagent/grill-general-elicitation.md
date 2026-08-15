# Grill 通用訪談：腳本 vs 本體（決策備忘）

> 狀態：**拍板建議**。不改 application code。  
> 日期：2026-08-15  
> 前提已鎖：每回合一題；server 擁有 confirm；Grill = glm-4.7-flash、thinking OFF、小 JSON；拓撲／官方 pick／assembler = TypeScript；禁止靜默降級；全球（非 HK-only）。  
> 證據：`CONTEXT.md`、`session-brief.ts`、`grill-clarify.ts`、`openrouter-planner.ts`、`modality-compiler.ts`、`official-crew-contract.ts`、[`grill-final-approach.md`](./grill-final-approach.md)、[`stage-model-decision.md`](./stage-model-decision.md)。

---

## 0. 一句裁決

**不要「無腳本」；也不要「為每個用例寫一條標準腳本」。**

最佳做法是 **C：能力本體（slot schema）＋條件式下一格**。  
訪談世界不是「研究腳本／修圖腳本」兩條，也不是 12 個官方 Crew、更不是 50 條 named playbook。世界是 **7 個能力家族**（由 `goals`＋交付物＋MIME 推斷）。Server 算「下一缺槽」；模型只做語意 patch＋把這一題講成人話。官方 Crew 只是高頻家族上的 **薄預設題序**，不是封閉宇宙。

**能不能開做（唯一規則）：**

```
ready_to_build =
    required_slots_for(inferred_family) 全滿
    AND compileSemanticSkeleton(brief, allowlist) ≠ capability_gap
    AND 無 blocking 附件閘門（該家族要求的 ready 資產都在）
    AND 用戶明確確認（CTA／確認文案；server 寫 confirmed）
```

模型說 ready **不算**。欄位填滿但編譯失敗 **不算**。編譯過但沒按確認 **不算**。

---

## 1. 為什麼純 A（無腳本）會失敗

A = 一顆通用面試官，自由聊到模型自己說齊了。

| 失敗模式 | 為何在本產品必然發生 |
|----------|----------------------|
| **漏槽** | 現況 prompt 已叫模型「缺 4 欄就問下一題」，但研究種類、附件先問、格式、要不要圖仍常被壓進自由發揮。glm 思考關＋`max_tokens` 256–384 **當不了可靠面試官**。 |
| **過早 confirm** | `grill-final-approach.md` 已禁模型自設 `confirmed=true`。A 把停止條件交給模型＝直接違反已鎖契約。 |
| **測不了** | 「下一題該不該問圖」若在模型腦子裡，就沒有 `missingBriefFields` 這種決定性測試。fixture 只能比文案，不能比閘門。 |
| **靜默降級** | 模型傾向「先做一版純文字」。CONTEXT：**需圖卻沒 designer／用戶拒附圖 → capability_gap，禁止靜默降成純文字 PDF**。A 無法保證。 |
| **與編譯器脫節** | `compileSemanticSkeleton` 已用 typed goals 走 document／I2I／T2I／I2V／text。A 填的是散文，不是編譯器契約。 |

結論：A 與已拍板的「Server 擁有訪談、模型只措辭」衝突。**否決 A。**

---

## 2. 為什麼純 B（全部標準腳本）會失敗

B = 每個用例一條 playbook（研究、修圖、PDF、影片、壁紙、podcast、翻譯、3D…）。

| 失敗模式 | 為何爆 |
|----------|--------|
| **組合爆炸** | 研究種類 × 格式 × 插圖 × 語言 × 附件狀態 × 篇幅。一條「研究腳本」其實是一棵樹，不是一條直線。 |
| **anything 無上界** | 產品承諾「什麼都能提」。用例無限；腳本目錄永遠落後。 |
| **12 Official ≠ 宇宙** | 官方 Crew 是 **Markets 產品**（Launch Standard 上架），不是訪談封閉集。CONTEXT 禁止發明第 13 個 official id；訪談卻必須接第 13、第 100 個 *請求*。 |
| **兩條範例腳本是假舒適** | 研究／修圖只證明「腳本能寫」。把它們當產品邊界＝用戶一講 podcast／翻譯／3D 就掉出世界。 |
| **維護** | 每加一個 official 或 My Crew 拓撲就複製一條訪談。題序漂移、文案三語、allowlist 選項會分叉。 |

結論：B 把「產品目錄」誤當成「需求本體」。**否決 B 作為主架構。**  
官方 12 條 **可以**各掛一段 **薄題序**（見 §3.3），但那不是 B。

---

## 3. 最佳：C — 7 個能力家族，不是 N 條腳本

### 3.1 詞彙（避免再吵「要不要腳本」）

| 不要叫 | 要叫 | 誰擁有 |
|--------|------|--------|
| 用例腳本、標準腳本、研究腳本 | **家族（family）**＝能力類 | TypeScript 推斷 |
| 模型決定問什麼 | **槽（slot）**＝該家族必填欄 | TypeScript `required_slots_for` |
| 50 條 playbook | **薄題序（thin playbook）**＝同家族內預設問法順序 | TypeScript；可選、可跳過已填 |
| 官方 Crew 匹配 | **加速 hint**（已有 `official-crew-acceleration`） | TypeScript；在 brief 齊之後 |

用戶要的「不要被兩條範例限制」＝ **不要 B 的封閉目錄**。  
用戶要的「清楚能不能做」＝ **決定性 predicate**，不是模型心情。

### 3.2 家族清單（7，能力向；對齊現況 compiler）

推斷來源：**只看** `SessionBrief.goals`＋`deliverables`／`constraints.format`＋附件 MIME／ready。**不看**腳本 catalog、不看用戶關鍵字表（語意進 brief 是模型的事；推斷家族是 TS）。

| # | Family | 推斷（示意） | 必填槽 | 編譯路徑（今日） |
|---|--------|--------------|--------|------------------|
| 1 | `compose_document` | `goals.document` | `content_topic`；`format`（pdf／docx／pptx／xlsx／md）；`style_media`（插圖策略）；`scale` | writer →（要圖則 designer）→ assembler |
| 2 | `compose_text` | `text` 且非 document／image／video | `content_topic`；`scale`；若 `research` 則加 `research_kind` | writer 和／或 researcher（QA 是步驟風味，不是新家族） |
| 3 | `generate_still` | `image` ∧ ¬transform ∧ ¬document ∧ ¬video | `content_topic`（題材）；`scale`（張數／尺寸）。風格可預設 | T2I designer |
| 4 | `transform_still` | `transform` ∧ `image` ∧ ¬document ∧ ¬video | **ready image 閘門**；transform 意圖（已在 topic／style）；`scale` | I2I editor／outpaint |
| 5 | `generate_motion` | `video` 且非「只 mux 現成片」 | 題材 **或** ready image（I2V／雪景）；`scale`（時長，上限 ≤5s／480p） | animator ± style-frame |
| 6 | `transform_av` | `transform` ∧ `video` | **ready video 閘門**；transform 意圖（mux／BGM／voice） | `video_processor` |
| 7 | `extract_ingest` | 抽取／正規化意圖 ∧ 文件 MIME；或 document＋transform 而無「新寫一篇」 | **ready document 閘門**；輸出格式（預設 md） | document-intelligence／normalizer |

**不是第 8 家族：** `capability_gap` 是 **終態**，不是訪談線。

**條件槽（掛在家族上，不開新家族）：**

- `research_kind`：僅當 `goals.research=true`（市場／學術／競品／內部決策…）。Honest Knowledge Brief **沒有** live web——題目必須讓用戶知道是「依提供材料＋推論」，不是瀏覽。
- `illustration`：僅 document（已是 `style_media`）。
- `source_asset`：transform／I2V／extract／mux —— **附件閘門優先於風格／張數**（`grill-final-approach.md` 4.2）。

**多目標：** 圖文 PDF = document＋image → 仍是 `compose_document`，插圖槽必問。  
文字＋圖但不要文件（社群包）→ **先問一個交付物維度**（圖組 vs 文件），再落入 1 或 3；不要發明第 8 家族。今日 compiler 對「text＋image 無 document」回 `free_draft`——產品上應收斂成「問交付物」或誠實 gap，**禁止**當 ready。

### 3.3 薄題序（可選；不是封閉世界）

只為 **高頻官方家族** 寫預設順序（已填則跳過）。建議 **≤6 條**，對齊 12 產品而不複製 12 份訪談：

| 薄題序 | 服務的官方產品（加速，非唯一入口） | 順序增量 |
|--------|-----------------------------------|----------|
| document-default | 提案 DOCX、插圖 PDF、QA Brief | format → 插圖 → scale → confirm |
| research-overlay | Knowledge Brief | 在 topic 前／內插入 `research_kind`＋「無 live search」誠實句 |
| still-transform | 照片重風格、壁紙 outpaint | **先附件** → 尺寸／張數 → confirm（風格可預設） |
| motion-i2v | 雪景、Idea-to-Video | 有圖？→ 無圖則要圖或改走「先 T2I 再 I2V」並讓用戶知成本／上限 |
| av-mux | Video Voice Enhancer／mux | **先影片** → 意圖 |
| extract | Document Intelligence | **先文件** → 輸出 md；掃描／需 OCR → gap（OCR 未 runtime_ready） |

社群貼文／品牌視覺 = `generate_still` 或「先問交付物」後進 document／still。**不必**各寫一條腳本。

### 3.4 現況四欄 vs 本體

今日 `missingBriefFields` = `deliverable` → `content_topic` → `style_media` → `scale`。這已是本體雛形，但：

- 把「研究種類／附件」壓進四欄 → 品質靠模型（`grill-final-approach.md` 已知缺口）。
- `isBriefComplete` **不是** `ready_to_build`（缺編譯與附件閘門）。
- `deliverable` 選項仍偏 PDF／圖／影片三選一，對「anything」過窄——應升成 **家族推斷＋format 槽**，不是加 20 個 deliverable id。

---

## 4. 「能不能做」檢查表（決定性）

依序，**全過才准進 My Crew 編譯／Quote**。任一失敗：繼續 Grill **或** `capability_gap`（問，不降級）。

1. **家族已推斷**  
   從 goals／deliverable／MIME 得到上表 1–7 之一。推不出 → 下一題只問 **交付物大類**（文件／靜圖／影片／純文字／抽取），仍一題。

2. **該家族 required slots 全滿**  
   `missingSlots(family, brief, assets) === []`。已填跳過。用戶一句話填多槽 → 0 題直達確認（CONTEXT 原意）。

3. **附件閘門**  
   - `transform_still`／多數 `generate_motion`：至少一張 **ready** image。無圖 → 下一題要圖，不准問風格。  
   - `transform_av`：ready video。  
   - `extract_ingest`：ready born-digital 文件。degraded／needs_ocr／failed → 誠實限制，**不准假裝已讀懂**。  
   - 用戶拒絕提供必要資產 → **blocking gap**（不是改做別的）。

4. **無 blocking capability_gap**  
   對 **同一份** `normalizeConfirmedBrief(brief)` 跑與上線相同的 `compileSemanticSkeleton`（或等價 allowlist 探針）：  
   - 要插圖但無健康 designer → gap，**禁止**改 `goals.image=false`。  
   - 文件格式不在 `{pdf,docx,xlsx,pptx,md/document}` → gap，可問「PDF 可以嗎？」作為 **明示替代**，不是靜默改 format。  
   - 無對應 runtime_ready worker（3D、TTS podcast、layout-preserving 翻譯…）→ gap。  
   - `free_draft` **不得**當 ready（未鎖拓撲）。

5. **誠實上限已寫進 brief 或確認摘要**  
   例：I2V ≤5s 480p；Knowledge Brief 無瀏覽；雪景不保證 face lock。漏寫不算 blocking，但 confirm 文案必須帶。

6. **用戶明確確認**  
   Server 設 `brief_field=confirm`、UI **建立 Crew** CTA。只有 CTA／「確認／準備好／go ahead」可把 `confirmed=true`。模型 JSON 的 `confirmed` **丟棄**。

7. **才編譯／挑官方加速／存 My Crew／Quote**  
   官方 12 = hint。對不上就走通用骨架。仍 verify handoff。`executable` 單獨不足（CONTEXT 閘門）。

**反例（一律 not ready）：**

- 四欄滿、模型說 go、用戶沒按 CTA。  
- 四欄滿、要圖、用戶說不要傳圖。  
- 四欄滿、要 podcast 音檔、allowlist 沒 TTS。  
- 研究意圖、沒問／沒填 `research_kind`、也沒有「依現有材料」的明示。  
- 附件 untrusted／partial，brief 卻當已理解全文。

---

## 5. 奇怪請求怎麼走（同一套槽，不是新腳本）

原則：先填 **通用槽**（家族、題材、格式、資產、規模）→ 編譯 → 能做就 confirm；不能做就 **gap＋一個出路題**（改目標／改格式／稍後再試且目標不變）。

### 「用這份 PDF 做 podcast」

1. MIME=PDF → 可抽 `extract_ingest` 槽（有檔可跳過要檔）。  
2. 交付物語意 = 音訊／節目 → **沒有** TTS／長音訊 worker → **blocking gap**。  
3. 出路題（擇一維度）：要文字逐字稿／節目大綱（`compose_text`／`compose_document`）？還是堅持音檔（停）？  
4. **禁止**默默交一篇「Podcast 企劃 PDF」卻講「做好了」。

### 「做 3D logo」

1. 家族先落 `generate_still`（題材=logo）。  
2. 「3D」超出 Seedream 靜圖契約（品牌視覺＝draft key visual，不是 VI／立體網格）。  
3. 出路題：2D 主視覺／假 3D 風格圖可以？堅持可旋轉 3D 資產 → gap。  
4. 用戶接受 2D → 走 still 槽＋confirm。官方 `brand-visual-draft` 僅加速。

### 「翻譯這份 deck」

1. 有 PPTX／PDF → `extract_ingest` 閘門。掃描件 → OCR 未 ready → gap。  
2. 「翻譯」= 新寫一份目標語文件 → `compose_document`＋format=pptx／docx／pdf。Assembler **能出 PPTX bytes，不保證版面／母片／動畫保留**。  
3. 出路題：接受「抽出文字 → 新簡報／新 DOCX」？還是要逐頁對版翻譯（gap）？  
4. 用戶接受可編譯路徑 → 填 topic（源語／目標語）、format、插圖（沿用／重產）、scale → confirm。

其他 anything 同一漏斗：推家族 → 填槽 → 編譯探針 → confirm 或 gap。  
**新官方 Crew 只增加薄題序與加速，不增加訪談宇宙。**

---

## 6. TypeScript vs glm

| 工作 | 誰 | 禁止 |
|------|----|------|
| 家族推斷、`required_slots`、下一 `brief_field`、附件 ready／degraded | **TS** | 模型選下一題 |
| allowlist 選項 id、`applyChoiceToBrief`、丟掉非法 id | **TS** | 模型發明維度 |
| `confirmed`、`build_crew_cta` | **TS** | 模型自 confirm |
| `compileSemanticSkeleton`、官方 hint、handoff、Quote／geo／circuit | **TS** | 模型選 `worker_ref`／第 13 official |
| capability_gap 觸發（無 worker／拒附檔／格式不支援） | **TS** | 靜默改 goals |
| 多語語意 → brief patch（含六個 goal 布林） | **glm** 思考關 | 關鍵字表當唯一真相 |
| 把「這一槽」寫成 question／recommendation／option **labels** | **glm** | 改 `brief_field` 或 option id 集合 |
| 壞 JSON／亂 id | **TS** fallback `buildMissingFieldGrill` | 重打到模型「再試一次就好」 |

模型輸入保持小：CURRENT_BRIEF＋本回合＋附件狀態＋「現在這一槽」。不要整本 catalog。WORKER_ROLES 最多三旗（有文件／有圖／有影片）——已見於 `grill-final-approach.md`。

---

## 7. 與兩條範例腳本的關係

研究／修圖 **不是產品邊界**，只是薄題序的兩個實例：

- 研究 = `compose_text` 或 `compose_document` ＋ `research` 條件槽。  
- 修圖 = `transform_still` ＋ 附件閘門。

實作時把它們寫成 **fixture 與題序表**，文案不要寫成「我們支援兩種任務」。

---

## 8. 拍板清單

- [ ] **否決 A**：無腳本、模型自決齊了。  
- [ ] **否決 B**：為每個用例／每個 official 複製標準腳本。  
- [ ] **採用 C**：7 家族 slot schema；條件槽；≤6 條薄題序。  
- [ ] **ready_to_build** = 槽滿 ∧ 編譯非 gap ∧ 附件閘門過 ∧ 用戶明示確認。  
- [ ] 官方 12 = 產品＋加速，不是訪談封閉集；anything 走同一槽，不行就 gap。  
- [ ] 不把 `free_draft` 當可開做。  
- [ ] 不在本備忘改 code。落地時擴 `missingBriefFields`／附件閘門，而不是加 `scripts/research.ts` 與 `scripts/enhance.ts` 當世界。

---

## 9. 不在本次做的事

- 不改 planner／brief schema／compiler／UI。  
- 不新增 official crew、不開 OCR／TTS／3D worker。  
- 不重開 Grill 模型或 confirm 契約。
