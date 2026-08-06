# Plan：Solid DeepSeek multi-intent Crew（童話＋插圖＋DOCX）

> **狀態**：PLAN ONLY（2026-07-31）— 不實作大改  
> **觸發案例**：粵語「500 字王子公主童話＋插圖＋docx」→ 系統建「文生圖 Crew」僅 1 步 Junior Designer；跟進「點解得一個 worker／要變 doc」仍 1 步 T2I  
> **截圖證據**：`Screenshot_2026-07-31_at_16.09.08-9216fd6c-0c40-4203-90b1-bc5a3d3d8dce.png`  
> **關聯**：`CONTEXT.md`（Assistant／runtime_ready）、`worker/src/planner/deterministic-draft.ts`、`worker/src/chats/service.ts`、`worker/src/planner/openrouter-planner.ts`、`worker/src/skills/handlers/document-assemble.ts`

---

## 1. 案例還原（產品失敗）

| 回合 | 用戶 | 系統實際 |
|------|------|----------|
| T0 | 寫 500 字童話（王子／公主）＋生成插圖＋給 **docx** | 立即「文生圖 Crew」· **1 Worker**（初級設計師／T2I）· **無 Grill** |
| T1 | 「寫完之後要變 doc…點解得一個 worker？」 | 再出同一個「文生圖 Crew」· 仍 1 步 T2I（UI 已進入執行／製作中） |

截圖文案與 step prompt 與程式 **字面相符**：

- Crew 標題：`文生圖 Crew`／`文生图 Crew` ← `titleFor(locale, 'image')`（`deterministic-draft.ts`）
- Step prompt：`按用户描述生成静帧图像／壁纸…` ← `buildDeterministicT2iCrewPlan` 的 zh-CN 文案

→ **不是** DeepSeek 自由排出的多步 plan；是 **deterministic T2I 路徑 hijack**。

---

## 2. 根因鏈（依嚴重度排序）

### RC1 — `wantsT2iDeliverable` 對「插圖」過寬，且優先於寫作／文件意圖（P0）

檔案：`worker/src/planner/deterministic-draft.ts`

```ts
// wantsT2iDeliverable — 命中 插畫|插圖|illustration|…
// wantsPdfDeliverable — 僅 pdf|報告|企劃|document|做成pdf… **不含 docx / doc / word**
```

對本案例字串模擬：

| 文字 | `wantsPdf` | `wantsT2i` | `clearT2i`（len≥8） |
|------|------------|------------|---------------------|
| 初始粵語 prompt（含「插圖」「docx」） | **false** | **true** | **true** |
| 跟進「变成 doc…」單獨 | false | false | false |
| `buildRequirementSummary` 拼接（含初始） | **false** | **true** | **true** |
| `"docx"` / `"变成 doc"`  alone | false | false | — |

**結論**：只要歷史裡還有「插圖」，deterministic 層就把整段需求當成 **純壁紙／文生圖**；**docx 對 heuristic 完全不可見**。

### RC2 — Grill 被 `clearT2i` 強制跳過（P0）

檔案：`worker/src/chats/service.ts` → `resolveAssistantPlannerOutcome`

```ts
const clearT2i =
  wantsT2iDeliverable(requirementSummary) &&
  allowlistHasImageWorker(allowlist) &&
  requirementSummary.replace(/\s+/g, '').length >= 8;
const forceReady = confirmed || clearT2i || (covered && need_clarification && len >= 40);
// need_clarification && !forceReady → 才會 grill
```

壁紙短 brief 的捷徑被套用到 **多意圖長 brief**：一命中 T2I 且 ≥8 字 → **永不 grill** → 直接 auto-build。

本案例至少缺 grill 的維度：語文／字數確認、插圖數量／風格、交付格式（docx vs PDF）、是否要圖嵌進文件。

### RC3 — `canDeterministicCover` + override 把 gap／clarification **壓成 1 步 T2I**（P0）

同檔 `draftAndPersistMyCrew`：

1. LLM `draftCrew` 後跑 `maybeDeterministicDraftOverride`
2. 若結果仍是 `need_clarification`｜`capability_gap` **且** `canDeterministicCover`（本案例 = T2I cover）→ **強制**再走 override，以假 `capability_gap` 觸發 `buildDeterministicT2iCrewPlan`
3. resolve 失敗時同樣 last-resort → 又是單步 T2I

`maybeDeterministicDraftOverride` 對已成功的 `crew_plan`／`draft` **通常保留** LLM 多步；但本案例標題／prompt 證明實際落地的是 **deterministic 單步**，代表 LLM 要嘛沒產出可 resolve 的多步 plan，要嘛被 clarification／gap 路徑吃掉後強制 T2I。

另：override 的 PDF 分支在 `wantsPdfDeliverable` 為 false 時 **永遠不會**搶回故事＋文件管線。

### RC4 — Follow-up PATCH 會重跑同一套 heuristic，不會「加角色」（P0）

- Session 已有 `crew_ref` → `resolveAssistantPlannerOutcome` **一律** `draftAndPersistMyCrew(..., existingCrewId)`（全量重寫 steps）
- `buildRequirementSummary` = 最近最多 6 則 user（＋部分 assistant context）拼接 → **初始「插圖」仍在** → 仍 `wantsT2i`／仍 `clearT2i`
- 跟進「doc」**不**觸發 `wantsPdfDeliverable`
- 現有測試只驗證風格改 prompt（壁紙 follow-up），**沒有**「抱怨只有 1 worker → 必須擴成 writer＋assembler」案例  
  （`chats.test.ts` · `follow-up chat PATCHes existing My Crew`）

PATCH 機制本身能換 steps；**意圖分類錯誤**導致 PATCH 仍寫回 1 步 T2I。

### RC5 — DOCX 非 runtime_ready；產品未誠實 capability_gap（P1，與 RC1 疊加）

| 能力 | 狀態 |
|------|------|
| `writer.mid.gemini-3.5-flash-lite` | `runtime_ready: true` |
| `graphic_designer.junior.seedream-5.0-lite` | `runtime_ready: true`（T2I） |
| `document_assembler.utility.local` | `runtime_ready: true`，但 **僅 PDF** |
| `skill.document.assemble` + `output_format: 'docx'` | `unsupported_config`（`document-assemble.ts`；測試明確 reject） |
| Catalog 說明 | 「docx／xlsx 尚非 runtime_ready」 |

正確產品行為：用戶要 docx → **誠實 gap／建議 PDF**（或 grill 選 PDF），**不**靜默當壁紙。今日：docx 被忽略 → 整單塌成 T2I。

### RC6 — Planner prompt 偏「單交付物捷徑」，缺 multi-output 管線規則（P1）

檔案：`worker/src/planner/openrouter-planner.ts`

- Turn／Draft 都強調：清晰 T2I → `no_match` + auto-ready；PDF → writer→assembler
- **沒有**：「寫故事＋插圖＋文件」→ writer →（optional）designer → assembler
- **沒有**：docx 未 ready 時的誠實話術
- Soft ≤4 steps 寫在 draft prompt — **不會**迫使 1 step（見 RC7）

### RC7 — Soft step cap ≤4 **不是**本案例原因（排除）

`SOFT_STEP_CAP = 4`／`HARD_STEP_CAP = 20`（`artifact-bus.ts`）。目標管線 2–3 步遠低於 soft cap。1 步來自 **T2I deterministic builder**，非 cap。

### RC8 — Deterministic PDF 本身也缺 illustrator（P2，次要）

`buildDeterministicPdfCrewPlan` = writer → assembler（**故意**不插 graphic_designer）。官方 PDF prototype 是 3 步（writer→designer→assembler），但 illustrated PDF 組裝仍弱（text PDF；`embed_images` 未真排版）。本案例主因仍是 **從未進 PDF 分支**。

---

## 3. 目標行為（Target）

```
用戶：童話＋插圖＋docx（或 underspecified 多意圖）
        │
        ▼
  Intent 分類（非互斥）
  · wants_story / wants_long_text
  · wants_illustration（附屬，非唯一交付）
  · wants_document_export（docx|pdf|doc|word…）
        │
        ├─ 不夠清楚 → need_clarification（單題＋options）
        │    例：交付格式 PDF vs DOCX；插圖張數；語文
        │
        └─ 夠清楚 → multi-step My Crew（≤4 soft）
              Step1 writer（500 字童話 Markdown）
              Step2 graphic_designer（可選；依插圖意圖）
              Step3 document_assembler
                    · 若要 pdf 或用戶接受 PDF 替代 → assemble PDF
                    · 若堅持 docx 且 runtime 未支援 → capability_gap／grill 提案 PDF
```

跟進抱怨「只有一個 worker／要變成 doc」：

- PATCH **同一** `crew_id`
- 依完整 requirement summary **擴充 steps**（加 writer／assembler），禁止再落回單步 T2I
- 若任務已在跑：產品需定義（建議：勿靜默改執行中 crew；回覆說明並 PATCH draft／下一版）— 截圖顯示跟進時已「製作中」，屬 UX 風險

---

## 4. 如何阻止 deterministic T2I hijack（設計）

### 4.1 Intent 優先級（建議）

引入互不互斥的 flags（名稱可調）：

| Flag | 訊號例 |
|------|--------|
| `wantsDocumentExport` | `docx`\|`pdf`\|`doc`\|`word`\|做成文件\|下載成… |
| `wantsLongFormWrite` | 寫一篇\|故事\|童話\|500字\|小說\|文案… |
| `wantsStillImage` | 現有 T2I 正則（壁紙／插圖／海報…） |

**規則（P0）：**

1. `wantsDocumentExport || wantsLongFormWrite` → **禁止** `buildDeterministicT2iCrewPlan` 作為最終 plan；禁止 `clearT2i` forceReady。
2. `wantsDocumentExport && !docxReady` → 寧可 grill／`capability_gap`（提案 PDF），**不可**塌成純 T2I。
3. 純壁紙／單圖 brief（無寫作＋無文件）→ 維持現有 T2I 捷徑（回歸 Example C）。
4. Override 順序建議改為：  
   **document(+optional illustrator) → pure T2I → I2V**；且 document 偵測必須含 **docx**。
5. 新增 `buildDeterministicStoryDocCrewPlan`（或擴 PDF builder）：  
   writer → [designer if illustration] → assembler；標題勿用「文生圖 Crew」。

### 4.2 Grill 閘門

- 刪除／收窄：`clearT2i` 不得套用在 multi-intent。
- `forceReady` 僅：用戶確認、或「單意圖且允許清單完整覆蓋、且無未支援格式」。

### 4.3 Follow-up

- 偵測抱怨／擴充意圖（「點解得一個」「再加」「变成 doc／pdf」）→ 強制重分類完整 history，**優先 document／write 管線**。
- Acceptance：PATCH 後 steps ≥2（理想 3），含 writer + assembler（± designer）。

---

## 5. Capability gap 誠實 vs 啟用 DOCX

| 選項 | 建議階段 | 內容 |
|------|----------|------|
| **A. 誠實 gap（預設 P0）** | P0 | docx 請求 → grill／gap：「MVP 可組裝 **PDF**；DOCX 尚未開放」＋ option「改產 PDF」 |
| **B. 啟用 docx worker** | P1+ | 擴 `document-assemble`（或新 skill）；catalog `io_contract`／`runtime_ready`；Credits 與 PDF 對齊或另訂 | 

**P0 不實作完整 DOCX**；先修意圖路由＋PDF 替代，避免再 hijack。

Illustrated document：MVP assembler 仍是 **text PDF**；插圖可作獨立 artifact 或後續 embed — 產品文案需對齊（勿承諾雜誌級排版）。

---

## 6. 分階修復（檔案路徑）

### P0 — 停止 hijack＋正確多步／誠實格式（本案例必須過）

| # | 變更 | 路徑 |
|---|------|------|
| P0.1 | 擴 document 偵測：`docx`\|`doc`\|`word`\|粵／普「文件／文檔」等；rename／拆分 `wantsPdfDeliverable` → `wantsDocumentExport` | `worker/src/planner/deterministic-draft.ts` |
| P0.2 | 新增 `wantsLongFormWrite`；`wantsT2iDeliverable` 在 write／document 並存時回 false 或降級為「附屬插圖」 | 同上 |
| P0.3 | `buildDeterministicStoryDocCrewPlan`（writer → optional designer → assembler）；禁止對 multi-intent 呼叫純 T2I builder | 同上 |
| P0.4 | `maybeDeterministicDraftOverride`／`canDeterministicCover`：document／story 優先；docx 未 ready 時 **不要** T2I cover | 同上 + `worker/src/chats/service.ts` |
| P0.5 | 收窄 `clearT2i`／`forceReady`；multi-intent 允許 grill | `worker/src/chats/service.ts` |
| P0.6 | Draft／Turn prompt：multi-output 管線＋docx→PDF 誠實話術 | `worker/src/planner/openrouter-planner.ts` |
| P0.7 | Stub 對齊同一 intent 順序（避免測試／fallback 漂移） | `worker/src/planner/stub.ts` |
| P0.8 | 單元／workflow 測試（見 §7） | `deterministic-draft.test.ts`、`chats.test.ts`、`workflow-examples.test.ts` |

### P1 — Follow-up 擴 crew＋UX

| # | 變更 | 路徑 |
|---|------|------|
| P1.1 | Follow-up「只有一個 worker／要 doc」→ PATCH 擴 steps 的 regression | `worker/src/chats/chats.test.ts` |
| P1.2 | 執行中 crew 被 PATCH 的產品規則（暫停／複製／提示） | chats service + web ChatScreen |
| P1.3 | Grill copy：插圖張數、PDF 替代 docx | planner language / openrouter prompts |
| P1.4 | （可選）DOCX runtime 或明確 Admin flag `docx_runtime_ready` | `document-assemble.ts`、catalog |

### P2 — 插圖 PDF 品質

| # | 變更 |
|---|------|
| P2.1 | Assembler 真 embed 插圖／對齊官方 PDF prototype 3-step |
| P2.2 | Deterministic PDF 在用戶明確要插圖時納入 designer |

**排除**：為修本案例去動 soft/hard step cap。

---

## 7. Acceptance tests（本案例字面）

### AT-1 Intent 分類（unit）

Prompt：`幫我寫一篇500字嘅故事，关于王子与公主，童话故事，最后幫我生成插圖同埋比一個docx 我`

- `wantsDocumentExport`（或等價）= true  
- `wantsLongFormWrite` = true  
- **不得**因「插圖」而 `clearT2i`／純 T2I deterministic 最終 plan  
- `wantsT2iDeliverable` 作為「唯一交付」應為 false（或僅 `wantsIllustrationAccessory` = true）

### AT-2 初次建 crew（integration）

- Grill **或** ≥2 steps（理想 3：writer → designer → assembler）  
- 標題 **不是**「文生圖 Crew」  
- steps 含 writer（或 researcher）+ document assembler；可含 graphic_designer  
- 若堅持 docx 且未實作：`need_clarification`／`capability_gap` 明確提 PDF 替代 — **禁止**單步 T2I

### AT-3 Follow-up PATCH

前置：錯誤的 1-step T2I crew（模擬今日 bug 狀態）或 AT-2 後用戶說：  
`寫完之后我要变成 doc .. 点解得一個worker ?`

- 同一 `crew_id`  
- steps 數量增加；含文件組裝（PDF）與寫作角色  
- **禁止**再次只有 Junior Designer

### AT-4 回歸：純壁紙仍 1 步 T2I

例：`画一张赛博朋克风格的城市夜景壁纸` → 仍可 1-step graphic_designer（Example C）。

### AT-5 回歸：純 PDF 推廣

既有 Example A：writer → assembler 仍綠。

### AT-6 Skill

`output_format: 'docx'` → 仍 `unsupported_config`（在啟用 DOCX 前）；planner 不得假裝可產 docx。

---

## 8. 驗證清單（對調查問題的直接答覆）

| # | 問題 | 答覆 |
|---|------|------|
| 1 | T2I／wallpaper override 是否偷走 multi-intent？ | **是**。`插圖` → T2I；`docx` 不進 PDF heuristic；再經 `clearT2i` + deterministic cover 鎖死 1 步。 |
| 2 | Grill 何時跳過？ | `clearT2i`（T2I + len≥8）或 confirm；本案例走前者，**0 grill**。 |
| 3 | Follow-up PATCH 會擴 steps 嗎？ | 會呼叫 PATCH／全量重寫，但 **重套同一 T2I deterministic** → 仍 1 worker。 |
| 4 | writer + docx runtime_ready？ | writer **ready**；assembler **ready 僅 PDF**；docx **未 ready**（skill reject）。 |
| 5 | Soft ≤4 是否逼成 1 step？ | **否**。 |
| 6 | Planner 多产出？ | Prompt 缺 story+image+doc 管線與 docx 誠實 gap；且被 deterministic 層蓋過。 |

---

## 9. 建議實作順序（實作時）

1. **P0.1–P0.4** intent + deterministic（最快止血）  
2. **P0.5–P0.6** grill／prompt  
3. **P0.8** 用 AT-1…AT-5 鎖回歸  
4. **P1** follow-up／執行中 UX  
5. **P1.4／P2** 真 DOCX／插圖 PDF（產品決策後）

---

## 10. Out of scope（本 plan）

- 重寫整個 DeepSeek planner 模型選擇  
- Marketplace／官方 Crew 硬綁（CONTEXT：不硬綁 recipe；deterministic 僅 allowlist 捷徑）  
- 靜默付費 recovery loop（既有禁止）
