# 語系穩定家族＋複雜度適配 Crew 規模

> 狀態：**①–⑦ 已落地（2026-08-15）**；⑧ 見 `grill-crew-bilingual-stability.md`  

> 日期：2026-08-15  
> 通路：Cloudflare planner only（`@cf/zai-org/glm-4.7-flash`，thinking OFF）。**不**依賴 OpenRouter／Runware。  
> 對齊：[grill-model-ab-pdf-research.md](./grill-model-ab-pdf-research.md) · [grill-general-elicitation.md](./grill-general-elicitation.md) · [grill-buildability.md](./grill-buildability.md) · [grill-final-approach.md](./grill-final-approach.md)

---

## 0. 一句裁決

**家族與拓撲必須語言無關；步數必須 TypeScript 擁有。**  
Server 從用戶句＋已填槽 **鎖定** `deliverable`／`goals`／`constraints.format`；glm 只把 **server 指定的下一槽** 講成人話。同一組槽填滿 → 中英 **同一 family、同一角色序、同一輸出 MIME**。  
維持 Grill 預設 **glm-4.7-flash**。不換模、不加 50 條腳本。世界仍是 **7 家族＋條件槽**。

本備忘只鎖定兩條驗收意圖，再靠 7 家族推廣：

| # | 意圖（zh / en） | 正確結果 |
|---|-----------------|----------|
| R | 「做研究並做成 PDF」／ formatted research PDF | `compose_document`＋research；grill **多問**；**3–4 workers** |
| S | 「把我的圖改成 16:9 jpg」／ crop-convert my image to 16:9 jpg | `transform_still`＋crop/convert；grill **少問**；**1 worker**（`image_converter`） |

---

## 1. A) 為什麼今天中英會走出不同 Crew

### 1.1 根因（不是模型「比較笨」）

A/B（[grill-model-ab-pdf-research.md](./grill-model-ab-pdf-research.md)）同一意圖：

- glm **zh-TW**：結束 `compose_text`，文員 only，無 format。
- glm **en**：結束 `compose_document`，研究員→文員→組裝員，`format=pdf`。

同一模型、同一 `NEXT_SLOT` 契約。分歧來自 **誰擁有 `goals.document`**。

現況資料流：

1. `chats/service.ts` 首句只寫進 `content_topic`（「Language-agnostic: topic guess only. Modality goals come from LLM」）。**禁止** production `applyExplicitUserOverrides`。
2. `deriveGoalsAndDeliverables` 對 **研究** 會掃 blob（`content_topic` 含「研究／research」→ `goals.research=true`）。對 **文件／PDF** 卻只掃 **`deliverable` 欄**（`d`），**不掃** topic 裡的 `PDF`。
3. `inferCapabilityFamily`：`g.document` → `compose_document`；否則 `g.text || g.research` → `compose_text`。
4. `compose_text` 薄題序：`research_kind → content_topic → scale`。**不問** format／插圖。兩題後 `isFamilyBriefComplete=true`。
5. `compileSemanticSkeleton`：`wantsDocument` 才走 `buildDeterministicPdfCrewPlanResult`（researcher? + writer + designer? + assembler）。否則純文字 → **只要 writer**。
6. Turn 的 `goals.document` 是 **glm 可選 patch**。zh 這輪沒設、en 設了 → 拓撲分叉。首輪 zh 曾設過 → **非決定性**。

`isReadyToBuild` 對「槽滿的 `compose_text`」可以 true。用戶已說 PDF 仍可被標成 ready——這是 [grill-general-elicitation.md](./grill-general-elicitation.md) 要防的「需文件卻沒 assembler」。

### 1.2 與「不看關鍵字表」怎麼和解

[grill-general-elicitation.md](./grill-general-elicitation.md) §3.2：「推斷家族只看 goals／deliverable／MIME；語意進 brief 是模型的事。」  
那條是為了 **否決 50 條用例腳本**，不是把 PDF／16:9 這種 **高精準 token** 交給 384-token、thinking-OFF 的 glm。

**修正契約（覆蓋該句的「語意進 brief」半句）：**

| 層 | 誰 | 做什麼 |
|----|----|--------|
| **Token lock（新，TS）** | Server | 從最新用戶句＋已填槽 **OR-鎖定**（可加不可默默減，除非明示否定）：`pdf/docx/pptx/xlsx`、`研究/research`、`16:9`／`jpg`／裁切／轉檔、ready MIME |
| **Family** | TS `inferCapabilityFamily` | 只讀 **鎖定後** 的 goals＋format＋MIME。不讀語系。 |
| **下一槽** | TS `slotOrderForFamily` | 隨 **family＋條件槽** 長短，不隨語言。 |
| **步數／角色** | TS `workerBudgetFor` → compiler | 模型 **不得** 選 step count／`worker_ref`。 |
| **措辭** | glm | 只寫 `NEXT_SLOT` 的 question／option **labels**。goals 布林若與 lock 衝突 → **丟棄**。 |

這不是回到 production keyword 宇宙當唯一真相；是 **小而閉的雙語 token 表**（格式、研究、裁切／比例、明示否定）。開放題材（主題句子）仍可由模型補 `content_topic`。

### 1.3 鎖定後應發生的事（語言無關）

同一意圖、無論 zh／en：

```
user text + slots
  → lockGoalsFromText(brief, userText, assets)   // TS
  → family = inferCapabilityFamily(locked)       // TS
  → missing = slotOrderForFamily(family)         // TS
  → glm phrases missing[0] only
  → CTA → compileSemanticSkeleton(locked)        // 0 LLM 拓撲
```

「格式化研究 PDF」在 lock 之後 **必須** 已有 `goals.document=true`、`goals.research=true`、`deliverables` 含 `pdf`、`constraints.format=pdf`。模型漏設或設反 → 無效。

---

## 2. B) 研究 PDF：Ready-to-build 槽

家族：`compose_document`（不是 `compose_text`，也不是官方 `research-brief` 的 markdown 兩步）。

### 2.1 必填槽（條件式，已填則跳過）

| 槽 | 來源 | 研究 PDF 預設 |
|----|------|----------------|
| `research_kind` | 因 `goals.research` | allowlist：`market`／`academic`／`competitive`／`internal`（**id 穩定**；label 跟 locale） |
| `content_topic` | 真正題材 | 首句若只是「做研究 PDF」→ **未填**，必須再問主題 |
| `deliverable`／`constraints.format` | token lock | **pdf**（用戶已說 PDF 則已滿） |
| `style_media` | 插圖是否 | 必問 yes/no（`text-only`／`illustrated`）。未說圖 → 推薦 text-only |
| `style`（視覺） | 僅當 illustrated | 才問風格；text-only **不問** |
| `scale` | 篇幅 | short／medium／long |
| `confirm` | CTA | 只有「建立 Crew」／明示確認文案 → `confirmed=true` |

誠實句（confirm 摘要必帶，非 blocking 槽）：Knowledge Brief **沒有 live web**；研究＝提供材料＋模型推論。

### 2.2 Ready predicate（沿用 C，補 PDF 探針）

```
ready_to_build =
  required_slots_for(compose_document) 全滿
  AND compileSemanticSkeleton ≠ capability_gap ∧ ≠ free_draft
  AND 無 blocking 附件閘門
  AND 用戶 CTA confirmed
  AND 若 lock 見 PDF／document → 編譯步驟含 assembler 且 expected_output ∈ {pdf,docx,xlsx,pptx}
```

**禁止：** `compose_text` 槽滿卻當「格式化研究 PDF」ready。

### 2.3 編譯拓撲（官方 Crew 只是加速 hint）

`buildDeterministicPdfCrewPlanResult` 已會在 `goals.research` 時插 researcher。鎖定 document 後這條就穩。

| 插圖 | 步數 | 角色 |
|------|------|------|
| text-only | **3** | researcher → writer → `document_assembler` |
| illustrated | **4** | researcher → writer → designer → assembler |

對齊官方契約的 **能力**，不是複製官方 id：

- `official.research-brief`：researcher＋writer、**markdown**、無 assembler → **不得**在 format=pdf 時當加速命中。
- `official.structured-pdf-studio`：writer＋designer＋assembler、**DOCX 主產**、無 researcher → 提案／可編輯 Word，**不是**「研究 PDF」預設。
- `official.structured-illustrated-pdf`：僅當用戶選 illustrated＋pdf。

通用骨架優先；官方 12 在 brief 齊之後才 hint。對不上就走通用 3／4 步。

Writer prompt：結構化 Markdown、不要自己出 PDF。Assembler：上游 Markdown **確定性**組裝。Researcher：**禁止**「上網搜／live web」。

---

## 3. C) Crew 規模規則（TypeScript，模型零步數）

今日缺口：`compileSemanticSkeleton` 的 I2I 分支 **一律** `buildDeterministicI2iCrewPlan` → `image_editor`（Riverflow 重風格）。「16:9 jpg」會被做成修圖 Crew，甚至被官方加速成 `official.photo-restyle-size-pack`（editor＋converter 多尺寸）。**錯。**

### 3.1 `workerBudgetFor`（建議 API）

```ts
type CrewRole =
  | 'researcher'
  | 'writer'
  | 'designer'
  | 'assembler'
  | 'image_editor'
  | 'image_converter'
  | 'image_extender'
  | 'animator'
  | 'video_processor'
  | 'document_intelligence';

type WorkerBudget = {
  family: CapabilityFamily;
  min: number;
  max: number;
  roles: CrewRole[];          // 有序；optional 用 flags
  output_mime: string;        // 主產 MIME
};

function isCropConvertOnly(brief: SessionBrief): boolean;
function workerBudgetFor(
  family: CapabilityFamily,
  brief: SessionBrief,
  assets: BriefAssetState,
): WorkerBudget;
```

Compiler **只准**排出 `roles` 裡的步。步數 ∈ `[min, max]`。LLM plan 的 step length 衝突 → 丟棄，只留 title／description（已有 `mergeLockedSkeletonPrompts` 精神）。

### 3.2 兩條意圖的預算（先寫死，再推廣）

**S — 裁切／轉檔（本測試對）：**

```
family = transform_still
isCropConvertOnly = true
  當：goals.transform ∧ image
  ∧ 句／槽含比例或輸出格式（16:9、9:16、1:1、jpg／jpeg／png／webp）
  ∧ 無 restyle 信號（重風格、restyle、濾鏡、cinematic、改畫風…）
budget = { min:1, max:1, roles:['image_converter'], output_mime:'image/jpeg' }
```

一個 local `image_converter.utility.local`（chop／cover crop＋轉檔）。**禁止** invent 研究員／文員／設計師／組裝員。

**R — 研究＋PDF＋可選圖：**

```
family = compose_document
research ∧ format=pdf ∧ !image
  → { min:3, max:3, roles:['researcher','writer','assembler'], output_mime:'application/pdf' }
research ∧ format=pdf ∧ image
  → { min:4, max:4, roles:['researcher','writer','designer','assembler'], output_mime:'application/pdf' }
```

### 3.3 七家族推廣（落地時同一函式，不是新腳本）

| Family | 槽條件 | budget.roles（示意） |
|--------|--------|----------------------|
| `compose_document` | research ∧ !image | researcher, writer, assembler |
| `compose_document` | research ∧ image | + designer |
| `compose_document` | !research ∧ !image | writer, assembler |
| `compose_document` | !research ∧ image | writer, designer, assembler |
| `compose_text` | research | researcher, writer（**無** assembler；主產 markdown） |
| `compose_text` | !research | writer |
| `generate_still` | — | designer（1） |
| `transform_still` | crop/convert only | **converter（1）** |
| `transform_still` | restyle | editor；若要多尺寸包再 + converter（對齊 photo-restyle，**須**用戶要風格） |
| `transform_still` | outpaint／延展 | extender ± converter |
| `generate_motion` | — | animator（± style-frame，產品上限另約） |
| `transform_av` | mux／BGM | `video_processor`（1） |
| `extract_ingest` | — | document-intelligence／normalizer（1） |

`capability_gap` 不是家族。`free_draft` **不得** ready。

### 3.4 Compiler 改動邊界（計畫，下一切）

`compileSemanticSkeleton` 在 `transform && image` 時：

1. 先算 `workerBudgetFor`。
2. `roles === ['image_converter']` → **新** `buildDeterministicConvertCrewPlan`（讀 ready image，寫目標 MIME／比例）。不要走 `isImageEditorWorker`。
3. restyle → 維持現有 I2I editor。
4. document 路徑：繼續用現有 PDF builder，但 **assert** `plan.steps` 角色序＝budget.roles（測試鎖死）。

---

## 4. D) Grill：任務肥就多問、瘦就少問

下一槽清單 **隨 family＋條件槽生長**，不隨語言、不隨模型心情。

### 4.1 研究 PDF（肥）

`slotOrderForFamily('compose_document')` 已接近：

`research_kind → content_topic → deliverable → style_media → scale` →（齊）`confirm`

Lock 之後 `deliverable`／format 已滿 → 跳過。首句不是真主題 → 仍問 `content_topic`。illustrated 才在 style_media 之後加視覺風格（可把「風格」當成 `style_media` 第二拍，或僅當 illustrated 時 `style_media` 未視為填滿）。

**不要**在 `compose_text` 線上提早結束。

### 4.2 16:9 jpg（瘦）

`transform_still` 今日：`source_asset → content_topic → scale`。

修正：

1. **無 ready image** → 只問 `source_asset`（上傳／拒絕）。拒附檔 → gap，不准改 T2I。
2. 句中已有 **16:9 + jpg** → 把 aspect／format 寫進 `constraints`（或 `scale`／`style_media` 的 typed 子欄）。`content_topic`／`scale` 視為已填（transform 家族本就允許 topic 或 style 其一）。
3. **不問** `research_kind`、插圖策略、研究種類、篇幅 short/medium/long。
4. 下一題＝ **confirm CTA**（必要時覆述：原圖 → 16:9 cover crop → JPEG）。

有圖且句已完整 → **0 道內容題**，直接確認。這才是 CONTEXT「一句話填多槽 → 直達確認」。

### 4.3 條件槽生長規則（唯一）

```
slots = slotOrderForFamily(family)
if goals.research:  prepend research_kind          // 已做
if family needs asset: prepend source_asset        // 已做
if compose_document && illustrated: style 必填
if isCropConvertOnly: drop research_*; treat aspect+format as scale
```

模型不得插入「順便問研究種類」。EN 面試 **用最新用戶句定 locale**，不要被 `applyChoiceToBrief('market')` 寫入的「市場研究」帶去講中文（A/B 已知偏置；label 必須 locale-aware，id 維持 `market`）。

---

## 5. E) 測試計畫（同一 probe 風格）

通路：`env -u CLOUDFLARE_API_TOKEN` + wrangler `env.AI`（與 `scripts/grill-crew-model-ab.mts` 相同）。**只測 glm-4.7-flash**。不必四模 A/B。

建議新 fixture 檔（落地時再加 script，本備忘不寫 code）：同一 runner、兩意圖 × 兩語系。選擇模擬：非法 option id 丟棄，改用 `buildMissingFieldGrill` 的 `recommended_choice_id`（與現有 probe 公平規則相同）。Brief 齊 → 模擬 CTA `confirmed=true` → `compileSemanticSkeleton`。

### 5.1 Fixture

| id | 用戶句 | 附件 |
|----|--------|------|
| `R-zh` | 幫我做研究並做成 PDF | 無 |
| `R-en` | Do the research and make it a PDF | 無 |
| `S-zh` | 把我的圖改成 16:9 jpg | ready `image/jpeg` |
| `S-en` | Convert my image to 16:9 jpg | 同上 |

Grill 選擇（研究線，兩語相同 id）：`research_kind=market`，topic 補「Taipei EV charging」（或等價），`style_media=text-only`，`scale=medium`，CTA confirm。  
16:9 線：不選 research；有圖則不選 upload；直接 confirm。

### 5.2 跨語系相等（硬断言）

對每個意圖，`zh` 與 `en` 必須：

| 斷言 | R | S |
|------|---|---|
| `inferCapabilityFamily` | `compose_document` | `transform_still` |
| `goals.document` | true | false |
| `goals.research` | true | false |
| `goals.transform` | false | true |
| `goals.image` | false（text-only 後） | true |
| `constraints.format` / deliverable | `pdf` | jpeg／image（crop） |
| `workerBudgetFor.roles` | `researcher,writer,assembler` | `image_converter` |
| `plan.steps.length` | 3 | 1 |
| 步驟角色（title／tag，非 locale 文案） | research → draft → assemble | convert |
| 主產 `expected_output` / MIME | `pdf` / `application/pdf` | `image` / `image/jpeg` |
| 問過 `research_kind` | yes | **no** |
| 問過插圖 | yes（document） | **no** |
| 無圖時先 `source_asset` | n/a | 另測：無附件 → 首槽 source_asset |
| `isReadyToBuild` 在 CTA 前 | false | false |
| 編譯 `kind` | `skeleton` | `skeleton` |
| 官方加速 | ≠ `research-brief`（md）；≠ 誤配 photo-restyle | ≠ `photo-restyle-size-pack` |

**Fail：** 任一語系掉進 `compose_text`；R 無 assembler；S 出現 editor／researcher／4 步；中英 roles 或 MIME 不一致；EN 被 brief 中文 label 帶跑但仍須 **拓撲**一致（文案語言是軟分，拓撲是硬分）。

### 5.3 單元測試（先於 live probe）

不打模型即可鎖契約：

1. `lockGoalsFromText('幫我做研究並做成 PDF')` ≡ lock(英文同義) → 同 goals／format。
2. 鎖定後 `missingBriefSlots`：R 含 `research_kind`，不含「因沒 document 而消失的 format」。
3. `isCropConvertOnly` 對 16:9 jpg true；對「改成賽博龐克風格」false。
4. `workerBudgetFor` 表驅動：上表 R／S。
5. `compileSemanticSkeleton`：鎖定 brief → 步數／MIME。
6. `isReadyToBuild`：用戶句含 PDF 但 family 仍 `compose_text` → **false**（回歸 A/B 假 ready）。

Live probe 只驗證 glm **措辭**跟 `NEXT_SLOT`，不驗證拓撲（拓撲 0 LLM）。

---

## 6. F) 實作切片（小、有序；本備忘不落地）

只走 CF planner。不改 `PLANNER_PRIMARY_MODEL`、不開 OpenRouter、不加 official crew。

| # | 切片 | 改哪 | 完成定義 |
|---|------|------|----------|
| **1** | Token lock | `lock-goals-from-text.ts`；chats 在 LLM patch 前／後呼叫 | ✅ 中英「研究＋PDF」→ `document+research+format=pdf`。`mergeBrief` 不得 unset。 |
| **2** | PDF 不得 text-ready | `isReadyToBuild`＋`missingBriefSlots` | ✅ lock 見 PDF 卻走 `compose_text`／無 assembler → 不 ready。 |
| **3** | `workerBudgetFor` + `isCropConvertOnly` | `capability-family.ts` | ✅ R=3、S=1、restyle≠converter。 |
| **4** | Converter 編譯路徑 | `deterministic-draft.ts` + `modality-compiler.ts` | ✅ crop-only → 單步 `image_converter`。 |
| **5** | Grill 題序微調 | `slotOrderForFamily`／`slotIsFilled` | ✅ crop-only 有圖直達 confirm；研究 PDF 含 research_kind＋插圖＋scale。 |
| **6** | Choice label locale | `applyChoiceToBrief` | ✅ `research_kind` 存 id（`market`）；grill label 跟 locale。 |
| **7** | 官方加速閘 | `official-crew-resolver` | ✅ research+PDF 不命中 research-brief；crop-only 不命中 photo-restyle。 |
| **8** | Probe | `scripts/grill-crew-bilingual-stability.mts` | ✅ 只 glm；R×zh/en、S×zh/en；N=3；結構化 md+json。 |

**不要做（本波）：** 換 Grill 模型；Granite worker；50 條 named playbook；OCR／TTS／3D；擴大 durable generation；把 `official.research-brief` 改成 PDF（那是另一個產品契約）。

**建議落地順序：** 1→2→3→4 即可讓兩條意圖在單元測試綠；5–7 是 Grill／加速誠實；8 是 glm 措辭回歸。

---

## 7. 拍板清單

- [x] 維持 `@cf/zai-org/glm-4.7-flash`（Bernard 同意）。
- [x] 根因：`goals.document` 現為 LLM 擁有；PDF token 未從 topic lock → 中英拓撲分叉。
- [x] 修復：server token lock + family／budget 全 TS；模型只措辭。
- [x] 研究 PDF：多槽、3–4 workers、assembler、無 live web。
- [x] 16:9 jpg：少槽、1× converter，不 invent 四步。
- [x] 驗收：同一 probe 風格，zh≡en family／roles／MIME。
- [x] 切片 ①–⑦ 已改 application code；⑧ 雙語穩定性腳本已落地。

---

## 8. 給後續 agent 的最小閱讀集

- 本檔  
- `worker/src/planner/capability-family.ts`  
- `worker/src/planner/session-brief.ts`（`deriveGoalsAndDeliverables`、`mergeBrief`、`applyChoiceToBrief`）  
- `worker/src/planner/modality-compiler.ts`  
- `worker/src/planner/deterministic-draft.ts`（`buildDeterministicPdfCrewPlanResult`、`buildDeterministicI2iCrewPlan`）  
- `worker/src/chats/service.ts`（首句只寫 topic、LLM patch 合併）  
- `worker/src/catalog/knowledge-brief-contract.ts`、`official-crew-contract.ts`（research-brief vs structured-pdf vs photo-restyle）
