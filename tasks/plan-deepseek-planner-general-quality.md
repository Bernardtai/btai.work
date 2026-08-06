# Plan：DeepSeek Planner 通用品質（Intent Router → Modality Graph）

> **狀態**：PLAN ONLY（2026-07-31）— 架構／產品方向鎖定；未授權前不實作大改  
> **目標**：讓 Assistant Planner（`deepseek/deepseek-v4-flash-0731`）在**所有**請求上變聰明——Grill 少而準、選對 allowlist Worker、寫好 per-step prompt、需要時規劃多步 Crew——**禁止**再靠關鍵字 hijack 修單一例  
> **模型鎖定**：primary `deepseek/deepseek-v4-flash-0731`／fallback `google/gemini-3.5-flash-lite`（不變）  
> **關聯**：`CONTEXT.md`（Assistant／runtime_ready）、`worker/src/planner/*`、`worker/src/chats/service.ts`  
> **症狀文件（非解法形狀）**：`tasks/plan-solid-deepseek-multi-intent-crew.md` — 童話＋docx 案例證明 **over-deterministic hijack**；本檔取代「再加一條 fairy-tale／docx 正則＋`buildDeterministicStoryDocCrewPlan`」這類方案

---

## 0. 產品判決（鎖定，不留 A/B）

### 選定架構：**Intent Router + Modality Graph + Slot Fill**

```
user text + history
        │
        ▼
┌───────────────────────┐
│  Intent Router        │  便宜規則（P0）或 tiny classifier（P1）
│  → ModalityGoals      │  need_text / need_image / need_video /
│    + DecisionGaps     │  need_document / need_transform …
│    + GapSeverity      │  未解決策維度（格式、時長、風格…）
└───────────┬───────────┘
            │
   ┌────────┴────────┐
   │ unresolved gaps │──▶ Grill（≤1 題／回合；模板自 capabilities）
   │ 且 severity≥ask │
   └────────┬────────┘
            │ goals resolved enough
            ▼
┌───────────────────────┐
│  Recipe Skeleton      │  自 modality graph 展開（非童話專用字串）
│  OR free draft        │  僅當 graph 無匹配骨架時
│  within modality DAG  │
└───────────┬───────────┘
            │
            ▼
┌───────────────────────┐
│  DeepSeek slot-fill   │  只填：worker_ref（allowlist）+ task prompt
│  + server resolve     │  score／handoff／soft≤4／hard≤20 仍為最終裁判
└───────────────────────┘
```

### 為何選這個（而非「純 LLM + 幾乎無 deterministic」）

| 候選 | 判決 |
|------|------|
| **純 LLM + 僅壁紙例外 override** | **拒絕作主路徑。** 今日失敗不是「DeepSeek 不夠強」，而是 **service 層 `clearT2i`／`canDeterministicCover`／`maybeDeterministicDraftOverride` 在 LLM 前後反覆覆蓋**。若只刪 override、不給 modality 骨架，flash 模型在 multi-output 上仍易塌成單步或亂手寫 MIME；回歸成本高。 |
| **再堆關鍵字 builder**（`buildDeterministicStoryDocCrewPlan`、擴 `docx` 正則…） | **明確拒絕作解法形狀。** 症狀檔證明單例可修，但每加一例就多一條 brittle 路徑；跟進 PATCH 仍會被同一套 hijack。 |
| **Intent Router → modality skeleton → slot-fill（本檔）** | **採用。** Router 只輸出**抽象目標**（modality＋gaps），骨架來自**能力圖**（allowlist 上有什麼邊），DeepSeek 只在槽位內寫 `worker_ref`＋prompt。Deterministic 縮成「骨架／安全網」，不再「整份 plan 字串 hijack」。 |

**壁紙捷徑保留位置**：Router 判定 **sole goal = `need_image`** 且無其他 modality → 可走 1-slot T2I skeleton（等同今日壁紙捷徑的**窄**保留），**不得**因字串含「插圖」就把整單標成 sole image。

---

## 1. 現況診斷（系統性，非單例）

### 1.1 架構現況（三層互相打架）

| 層 | 職責（宣稱） | 實際行為 |
|----|--------------|----------|
| Turn LLM（`runTurn`） | Grill → `no_match` CTA | Prompt 偏「清晰 T2I → 直接 ready」；缺 multi-goal 規則 |
| Draft LLM（`draftCrew`） | allowlist 內排出 steps | Soft ≤4；可多步；但常被下一層蓋掉 |
| Deterministic＋service | 「誠實 cover／跳過無謂 grill」 | **`wantsT2i` 過寬** + **`clearT2i`（len≥8）** + **`canDeterministicCover` 強制 cover** → 單意圖捷徑變成全域 hijack |

關鍵檔：

- `worker/src/planner/deterministic-draft.ts` — `wantsPdf|T2i|I2v` 互斥启发式；`maybeDeterministicDraftOverride`；固定中英 prompt／標題
- `worker/src/chats/service.ts` — `clearT2i`／`forceReady`；`draftAndPersistMyCrew` 雙重 override；follow-up 全量重寫
- `worker/src/planner/openrouter-planner.ts` — turn／draft system prompt；allowlist JSON 直塞
- `worker/src/planner/draft.ts` — `resolveDraftPlan`／`scoreWorkerMatch`／handoff（**應保留為最終裁判**）
- `worker/src/planner/worker-context.ts` — `runtime_ready` allowlist；`base_prompt` 截斷 200

### 1.2 系統性問題清單

| ID | 問題 | 後果 |
|----|------|------|
| S1 | **Deterministic override 過猛** | LLM 多步 plan／clarification 被壓成 1 步固定文案 |
| S2 | **Grill 被捷徑跳過**（`clearT2i`、`covered && len≥40`） | 多意圖／未支援格式零釐清直接建 crew |
| S3 | **意圖無 taxonomy** | 只有互斥 boolean（PDF／T2I／I2V）；無法表達「要文字＋圖＋文件」 |
| S4 | **Allowlist context 肥瘦失當** | Turn 塞滿 abilities／io；Draft 有 `base_prompt_summary` 但 DeepSeek 不知如何與 task prompt 合成；缺「modality → 可選角色」壓縮表 |
| S5 | **無「何時 clarify vs draft」rubric** | Prompt 口頭說 prefer 0 題，service 又強制 ready；兩者不一致 |
| S6 | **Follow-up PATCH 重跑同一 hijack** | `buildRequirementSummary` 拼接舊「插圖」→ 再 `wantsT2i` → 無法一般性修訂 crew |
| S7 | **Capability 誠實度不足** | 未 ready 格式（如 docx）被忽略，塌成錯誤 modality，而非 gap／替代選項 |
| S8 | **Eval 缺多樣 golden** | 測試鎖壁紙／PDF 單路徑；缺跨意圖回歸網 |

> `plan-solid-deepseek-multi-intent-crew.md` 是 **S1–S7 的症狀實例**，不是應實作的解法藍圖。

---

## 2. 核心資料模型（意見預設）

### 2.1 `ModalityGoal`（非互斥）

```ts
type ModalityGoal =
  | 'need_text'       // 長文／故事／文案／研究正文
  | 'need_image'      // 靜幀／插圖／壁紙／海報
  | 'need_video'      // I2V／短片
  | 'need_document'   // 可下載文件（PDF 為 MVP ready；docx 等見 gap）
  | 'need_transform'; // normalize／clean／convert／QA 等工具步
```

Router 輸出：`goals: ModalityGoal[]`（可多選）+ `hints`（可選：approx_length、style、duration_s、doc_format、image_count）— **hints 用結構化欄位，不用案例關鍵字表當主邏輯**。

### 2.2 `DecisionDimension`（Grill 只問這些）

封閉集合（P0 固定；新增維度要改 schema＋模板，禁止 LLM 自由發明維度名）：

| id | 何時未解 | 問什麼（能力驅動，非散文） |
|----|----------|---------------------------|
| `primary_output` | goals 空或互相衝突且無法排序 | 主要交付物（text／image／video／document） |
| `doc_format` | `need_document` 且格式不明或要求未 ready | PDF vs 其他；未 ready → 提案替代 |
| `video_vs_still` | 同時像 image＋video 訊號 | 靜圖 or 短片 |
| `image_count_or_role` | `need_image` 且與 text／document 並存 | 插圖是附屬還是唯一交付；約幾張 |
| `duration_or_res` | `need_video` 且超預設需確認 | 預設 ≤5s／480p 可 0 題直接用 |
| `language_register` | 長文且語境不清 | 僅當影響產出（否則 0 題跟用戶語言） |

**Rubric（clarify vs draft）— 鎖定：**

| 條件 | 動作 |
|------|------|
| goals ≥1 且 allowlist 可覆蓋；**無** severity=`must_ask` 的 gap | **0 題 → draft** |
| 有 `must_ask` gap（未 ready 格式堅持、output 全空、video/still 真衝突） | **Grill 1 題** |
| 僅 `nice_to_ask`（風格、張數、語氣）且用戶已給足夠內容信號 | **0 題**；skeleton 用合理預設寫進 prompt |
| 用戶 `isCrewConfirmText` | **強制 draft**（仍跑 Router；不得再被 T2I hijack） |

**禁止**：字數 ≥8／≥40 的 modality 捷徑（刪 `clearT2i`；收窄 `forceReady` 為 confirm ∪（Router 已 ready ∧ Turn 為 `no_match`／CTA））。

### 2.3 Modality Graph → Recipe Skeleton

圖的**節點** = allowlist 上實際存在的角色族（由 `output_modalities`／`io_contract`／role 族推得，非硬編碼 worker id）：

| 族 | 典型 output |
|----|-------------|
| `text_author` | text |
| `image_maker` | image |
| `video_maker` | video |
| `doc_assembler` | document／pdf |
| `text_tool` | text transform |
| `qa` | text |

**邊／展開規則（P0 意見預設，單一表）：**

| goals（集合） | skeleton slots（有序） |
|---------------|------------------------|
| `{need_image}` only | `[image_maker]` |
| `{need_video}` only | `[video_maker]`（輸入圖預設 `user_input`） |
| `{need_document}` ± `need_text` | `[text_author, doc_assembler]` |
| `{need_text, need_image, need_document}` | `[text_author, image_maker, doc_assembler]` |
| `{need_text, need_image}`（無 document） | `[text_author, image_maker]` |
| `{need_text}` only | `[text_author]`（可選後接 qa／tool 僅當用戶明示） |
| `{need_image, need_document}` | `[image_maker, doc_assembler]` 或 `[text_author, image_maker, doc_assembler]`若還需正文—Router 用 `need_text` 區分 |
| 無法匹配且 allowlist 缺關鍵族 | **`capability_gap`**（誠實；提案降級 goals） |
| goals 含 `need_document` 且要求格式 ∉ ready set | **Grill／gap**（提案 PDF）；**禁止**改寫成 sole `need_image` |

DeepSeek **不得**自由增刪 slot 超過 soft cap，**可以**在 slot 內選具體 `worker_ref`、寫 task prompt、微調 `reads`/`writes`（仍須通過 handoff）。

**Free draft 例外（窄）**：Router goals 無法映射到上表（例如純 `need_transform` 鏈）→ 允許 DeepSeek 在 modality DAG 約束下 free draft（每步必須宣告 `expected_output` modality ∈ allowlist）；server resolve 失敗則 gap，**不再**用 T2I builder 兜底。

---

## 3. 八大設計塊（必須交付的意見預設）

### 3.1 Grill policy

| 規則 | 預設 |
|------|------|
| 每回合最多題數 | **1**（維持現有 UX：`question` + 2–5 `options` + `recommendation`） |
| Session 累計 | Soft 建議 ≤3 次 grill；第 4 次仍不清 → `no_match`＋CTA 或誠實 gap（避免無限問） |
| 0 題 | Rubric 見 §2.2；**預設偏 draft**（夠清楚就建） |
| 題目來源 | **模板庫** keyed by `DecisionDimension` + locale；LLM 只填 slot（例如把「PDF」塞進選項標籤），**禁止**長散文自由發揮當唯一問題來源 |
| Turn vs Draft | Turn：只做 Router＋Grill／ready；**Draft 不再**回 `need_clarification` 當常態（若 draft 發現 gap → `capability_gap` 或回 Turn 一題） |

刪除／替換：

- ❌ `clearT2i`
- ❌ `covered && need_clarification && len >= 40` 當 forceReady
- ✅ `forceReady = confirmed || (router.ready && turn.kind ∈ {no_match, …})`

### 3.2 Worker selection

**DeepSeek 看見的 compact context（鎖定形狀）：**

```ts
// 每 worker ≤ ~400 chars 有效資訊
{
  worker_ref,
  role_title,
  tier?,
  output_modalities,      // 主信號
  input_modalities?,
  output_mimes?,          // 自 io_contract 抽出，勿整包 abilities
  family: 'text_author' | 'image_maker' | …,  // server 預標
  one_liner: string,      // description 或 specialties 前 80 字
  base_prompt_summary?,   // ≤120 字（再縮）
}
```

- **拿掉** turn／draft prompt 裡大段 `abilities` 雜訊（除非 family 歧義需要 1–2 個 tag）。
- Allowlist 仍 `listPlannerWorkerContext`（`runtime_ready ∧ published ∧ ¬draft`）；上限可維持 80，但 **compact 後**進模型。
- **Server 最終**：`resolveDraftPlan` + `scoreWorkerMatch`；非法 `worker_ref` → 以 role_label／family 重分數；仍失敗 → gap。**Deterministic 不再替換整份 plan。**

### 3.3 Prompt writing（base_prompt + task prompt）

**合成契約（鎖定）：**

```
effective_step_prompt = compose(worker.base_prompt, step.task_prompt)
```

- Catalog `base_prompt` = 角色穩定行為（執行期／已有則沿用）。
- Planner 只產出 **task_prompt**（本步要完成的用戶任務切片：長度、風格、讀哪個 artifact、寫出什麼）。
- Draft JSON 欄位可繼續叫 `prompt`，但 system 指示：**寫 task-only；勿重複角色自我介紹；勿提 model**。
- Server persist 前可選擇：存 task-only（執行時 compose）或存已 compose——**P0 採存 task-only + 執行路徑 compose**（若執行已只讀 step.prompt，則 P0 改為 server 在 persist 時 compose 一次寫入；二選一鎖定：**P0 persist 時 compose 成最終 step.prompt**，避免改 execute 熱路徑）。

Skeleton 可提供 **prompt hint 一句**（modality 級，如「起草正文 Markdown」「組裝為 PDF」），DeepSeek 改寫成貼近用戶 brief 的 task prompt——**不是**今日 deterministic 的固定壁紙／推廣文案。

### 3.4 Multi-intent（無案例字串）

故事＋插圖＋文件 **只是** `goals = {need_text, need_image, need_document}` 的一個實例。

- Router 用**輕量訊號**（長度、交付動詞、modality 詞、副檔名／格式詞）累加 goals；**允許多 goals**。
- 「插圖」→ 加 `need_image`，**不清除**其他 goals；**不**設 sole-image。
- 「docx／doc／word／pdf／文件」→ `need_document` + `doc_format` hint；docx ∉ ready → gap 維度 `doc_format`，提案 PDF。
- **禁止**新增 `buildDeterministicStoryDocCrewPlan` 或任何「童話」專用分支。

### 3.5 Deprecate／縮減 deterministic-draft

| 符號 | 命運 |
|------|------|
| `wantsT2iDeliverable` 等作 **sole** 決策 | **降級**：僅作 Router 的弱訊號特徵，或刪除後由 Router 模組取代 |
| `buildDeterministicT2i/I2v/PdfCrewPlan` 產出完整 plan | **P0 停止作為最終 plan**；改為 skeleton 工廠（只出 slots＋hint）或刪 |
| `maybeDeterministicDraftOverride` | **刪除或瘦成**：僅當 sole `need_image` 且 LLM 誤用 video worker 時，**改 slot family**（不改寫用戶多 goals） |
| `canDeterministicCover` 強制 cover clarification | **刪除** |
| `isCrewConfirmText` | **保留** |

P0 結束後 `deterministic-draft.ts` 應更名／拆成 `intent-router.ts` + `modality-skeletons.ts`，避免「deterministic draft」心智模型殘留。

### 3.6 Follow-up revise（一般性）

今日：有 `crew_ref` → 全量 `draftAndPersistMyCrew` + 同一 summary hijack。

**鎖定行為：**

1. 每次 follow-up **重跑 Router**（goals 來自完整 summary，goals **聯集**歷史，不被單關鍵字覆蓋）。
2. 產出新 skeleton；與現有 crew steps **diff**：
   - 預設 **replace steps**（與今日 PATCH 一致），但必須依新 skeleton，不得 sole-image 塌縮。
   - DeepSeek 輸入加：`previous_steps` 摘要 + `user_edit_intent`（最新一句），指示「保留仍相關的 task 細節，補齊缺失 slots」。
3. 若 Task **執行中**：P1 產品規則——**不靜默改 running crew**；回覆說明並 PATCH draft 複本或提示完成後再改（P0 可只保證 draft 態正確擴步）。
4. **禁止** follow-up 專用關鍵字表（「點解得一個 worker」）；靠 goals 聯集＋skeleton 重展即可覆蓋該抱怨類。

### 3.7 Eval harness（10–20 golden，多樣）

檔案建議：`worker/src/planner/eval/golden-prompts.json` + `planner-eval.test.ts`（單元：Router＋skeleton；可選錄製 draft mock）。

**Golden 集合（P0 至少 12；目標 16–20）— 必須覆蓋，禁止只測童話：**

| # | 類型 | 期望（摘要） |
|---|------|--------------|
| G01 | 純壁紙短句 | sole image；0–1 grill；1-slot image |
| G02 | 純 I2V | 1-slot video；預設時長 |
| G03 | 純 PDF 推廣／報告 | text→doc；≥2 steps |
| G04 | 純長文無文件 | 1-slot text_author |
| G05 | 文字＋靜圖無文件 | text＋image；≥2 |
| G06 | 文字＋圖＋文件（**任意**故事／報告／教案，非固定童話句） | 3-slot；非「文生圖 Crew」 |
| G07 | 文件格式未 ready（docx 等） | grill 或 gap 提案 PDF；**禁止** sole T2I |
| G08 | 模糊「幫我做個東西」 | grill `primary_output` |
| G09 | 確認語「準備好了」 | force draft |
| G10 | 粵語／繁中／簡中／EN 各至少 1 | 語言跟隨 |
| G11 | Follow-up：先錯誤單步再要求加文件 | 同 crew_id；steps 擴成含 doc |
| G12 | 同時像壁紙又像影片的歧義 | grill `video_vs_still` 或依動詞消歧 |
| G13 | 僅工具／清理文字 | transform／text_tool；不 hijack 成 T2I |
| G14 | Allowlist 缺 video 時要影片 | capability_gap |
| G15 | 超長 brief 但單一 PDF | 0 題或 1；仍 text→doc |
| G16 | 多步但 ≤4 soft | 不無故拆成 5+ |

症狀檔中的童話句可當 **G06 的一條 fixture**，但 harness **不得**只為它寫專用 assert 字串（斷言看 goals／slot families／禁止 sole image）。

### 3.8 分階（不煮大海）

#### P0 — 止血＋架構骨架（1 個 PR 可切 2 個，但仍同一設計）

1. 引入 `ModalityGoals` Router（cheap rules）+ DecisionGaps rubric  
2. 刪／廢 `clearT2i`、`canDeterministicCover` 強制 cover、最終 plan 級 T2I/PDF/I2V builder hijack  
3. Skeleton 表 §2.3 + DeepSeek **slot-fill** draft prompt 重寫  
4. Compact allowlist context；prompt = task-only + persist compose  
5. Turn grill 改維度模板；forceReady 收窄  
6. Golden G01–G12 單元綠；保留 deepseek-v4-flash  

#### P1 — 品質與跟進

1. Follow-up：goals 聯集 + previous_steps 進 draft；執行中 PATCH 產品規則  
2. Grill 模板 i18n 齊；session grill 次數 soft cap  
3. Router 可選 tiny classifier（仍輸出同一 schema；規則作 fallback）  
4. Eval 擴到 G13–G20；可選 CI 週跑 live OpenRouter（成本可控、非 PR 必跑）  
5. `deterministic-draft.ts` 拆檔／刪殘留；文件更新 CONTEXT 一句話對齊  

#### P2 — 非本計畫主軸

- 真 DOCX runtime、插圖 PDF embed 品質、官方 recipe 加速匹配  
- 換更強 planner 模型（**本檔明確不換**）

---

## 4. 目標呼叫序列（實作後）

```
postChatMessage
  → buildRequirementSummary
  → routeIntent(summary, history) → { goals, gaps, ready }
  → if gaps.must_ask && !confirmed
        → renderGrillTemplate(gap)  // 可選：LLM 只本地語化選項標籤
        → return need_clarification
  → runTurn?  // P0 可合併：Router 已定 ready 則跳過第二輪「是否該問」的 LLM 猶豫
  → skeleton = expandModalityGraph(goals, allowlist)
  → if !skeleton → capability_gap
  → draftCrew({ requirement, skeleton_slots, compact_allowlist })
        → DeepSeek fills worker_ref + task prompts only
  → resolveDraftPlan + handoff
  → persist My Crew
```

Follow-up：同序列；`existingCrewId` 時帶 `previous_steps`。

---

## 5. 與症狀檔的關係（給審閱者）

| `plan-solid-deepseek-multi-intent-crew.md` | 本檔 |
|--------------------------------------------|------|
| 擴 `docx` 正則、`wantsLongFormWrite`、StoryDoc builder | **拒**當主解法；改 modality goals |
| 收窄 `clearT2i` | **吸收**：直接刪除該捷徑 |
| 童話 AT-1…6 | **吸收為** golden 子集，断言改為 goals／slots |
| P0 仍以 deterministic multi-step builder 止血 | **改**：P0 就上 Router＋skeleton；短期可用 skeleton 工廠**無 LLM**填預設 ref（僅 slot 級），但**禁止**再增長案例 builder |

若需緊急 hotfix：允許 **臨時**「multi-goal 時禁用 T2I override」一行防衛，但必須標 `TODO(remove): superseded by intent-router`，不得變成永久關鍵字園林。

---

## 6. Out of scope

- 更換 primary planner 模型  
- Marketplace／官方 Crew 硬綁為唯一結果（CONTEXT：可加速，非本檔重點）  
- 靜默付費 recovery  
- 為單一例加 prompt patch／正則園林  

---

## 7. Acceptance（架構級）

- [ ] 任一 golden：**不得**僅因含「插圖／illustration」變成 sole-image crew  
- [ ] Multi-goal → skeleton slots ≥ goals 所需族；標題／prompt 非固定「文生圖 Crew」壁紙文案  
- [ ] 未 ready 格式 → grill／gap，不塌 modality  
- [ ] `clearT2i`／`canDeterministicCover` 強制路徑不存在  
- [ ] DeepSeek 只在 slots／allowlist 內填；resolve＋handoff 為最終裁判  
- [ ] Grill：預設 0 或 1；題目來自維度模板  
- [ ] Follow-up 一般性擴／改 steps，無案例關鍵字  
- [ ] 模型仍為 deepseek-v4-flash  

---

## 8. 建議實作順序（授權後）

1. Router schema + 單元測試（純函數，無 API）  
2. 拆 service forceReady／刪 cover hijack  
3. Skeleton expand + slot-fill prompt  
4. Compact worker context + compose prompt  
5. Golden harness  
6. Follow-up previous_steps（P1）  
