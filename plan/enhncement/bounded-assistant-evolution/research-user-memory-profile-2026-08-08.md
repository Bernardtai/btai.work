# 使用者記憶／Profile／偏好 — Research（僅研究，無程式變更）

> **日期**：2026-08-08  
> **狀態**：**Research only** — 建議與邊界；**不是**實作規格、**不是** Adaptive Evolution 已完成  
> **對齊**：Bernard 目標＝使用者忘記模型；Workers＝模型；Crew＝工作流；補缺槽；快＋品質；production-level  
> **內部錨點**：`CONTEXT.md` · [`archive-decision-appendix-2026-08-06.md`](./archive-decision-appendix-2026-08-06.md) · [`progress-vertical-slice-2026-08-06.md`](./progress-vertical-slice-2026-08-06.md) · [`README.md`](./README.md) · `worker/src/experience/trajectory.ts` · `worker/src/planner/task-contract/contract.ts`（已預留 `RequirementSource = 'user_memory'`）

---

## 0. 一句話裁決

**btai 需要的是「有 provenance 的結構化偏好／成功軌跡索引」，不是 ChatGPT 式背景 Dreaming、也不是 Mem0／Zep 整包記憶層。**  
下一階段若做個人化，應掛在 **Task Contract Lite + ConfirmationReceipt +（未來）durable trajectory** 之上，以 **hint／provisional** 補缺槽，**禁止**靜默升權成 control 或靜默花 Credits。

附錄已寫死：**禁止宣稱「個人化 preference memory 已上線」**；durable experience bus／adaptive selector **deferred**。

---

## 1. 產品語彙對照（為何「記憶」在 btai 不同）

| 通用 Agent 語彙 | btai 產品語彙 | 個人化應作用於 |
|-----------------|---------------|----------------|
| Model / LLM | **Worker**（職級＋Role-forward；永不暴露 model ID） | 職級／capability class 偏好，**不是** model slug |
| Workflow / pipeline | **Crew**（官方或 My Crew） | 成功 Crew 拓樸、deliverable 型別、步驟偏好 |
| Agent memory | **Experience trajectory**（refs／hash／typed facts）＋未來 profile | 事件與歸因，非 raw chat 全文 |
| User prefs | Task Contract `preferences.*` + studio locale | quality／cost／latency／locale／風格約束 |

核心產品不變式（CONTEXT）：Assistant／Grill／Planner **平台付費**；執行仍 Quote→Reserve→Capture；**禁止** silent recovery／跨 logical-model swap。

---

## 2. 業界怎麼存「偏好／風格／約束／成功任務」

### 2.1 對照表（精簡）

| 系統 | 存什麼 | 讀取時機 | 寫入／治理 | 對 btai 的可取之處 | 不可照搬之處 |
|------|--------|----------|------------|--------------------|--------------|
| **Mem0** | 抽取後的 facts；user／agent／app／run 四維隔離；向量＋（平台）graph | 每 step `search` 注入 | LLM 抽取、去重、衝突處理 | **user vs task／run 生命週期分離**；scoped isolation | 自動抽取易升權；與 Credits／Confirmation 無原生對齊 |
| **Zep／Graphiti** | 時序知識圖；fact 帶 valid-time／transaction-time；episodes→entities | Context block 組裝（高 recall、低延遲宣稱） | 矛盾時 invalid 舊邊、不刪歷史 | **stale／時間有效**；provenance；不 dump 全文 transcript | 圖基礎建設重；btai 尚無 durable event bus |
| **Letta／MemGPT** | Core **memory blocks**（always-in-context）＋ archival 檢索 | 每輪編譯進 prompt | Agent 自編輯 block；label／limit | **分塊、有上限、persona vs human**；明確「永遠可見 vs 檢索」 | Agent 自改記憶 ≠ btai 的 user authority；不可讓 planner 自寫 control |
| **LangGraph Store** | Cross-thread KV；namespace（常含 `user_id`）；可選語意 search | Node 內 `get`／`search` | 應用程式顯式 `put` | **Checkpointer（session）≠ Store（跨 session）** 分層；TTL 可選 | 需自訂 schema／權威邊界；不是開箱個人化 |
| **ChatGPT Memory** | Saved memories＋「參考聊天紀錄」／Dreaming 背景合成 | 新對話開頭注入 | 使用者可關／刪；摘要頁不完全等於底層狀態 | UX：可關、臨時聊天、可見摘要 | **自動合成＋不完全可稽核** ↔ btai fail-closed／Credits 衝突大 |
| **Claude.ai** | Profile instructions（全域）＋ Project instructions／knowledge（專案）＋ styles | 專案內聊天自動帶 | 使用者顯式編輯；知識可 RAG | **全域 vs 工作區** 分層；指令是使用者寫的 | 偏聊天產品；無 Quote／Worker 閘門 |
| **Claude Code** | `CLAUDE.md`（人寫規則）＋ Auto Memory（`MEMORY.md` 索引＋主題檔） | Session 起載入；主題 on-demand | 規則≠強制（hooks 才硬擋） | **人寫硬規則 vs 機器筆記**；索引限長（200 行／25KB） | 本機檔案模型；非多租戶 SaaS |
| **Cursor** | User Rules／Project Rules／Team Rules／`AGENTS.md`／skills | Agent chat 組裝 | 人寫；glob／always／manual | **可移植、可版本控管的約束**；個人 vs 專案分離 | 無「成功任務軌跡」；非計費系統 |

### 2.2 來源（URLs）

- Mem0 架構／隔離：<https://github.com/mem0ai/mem0> · <https://github.com/mem0ai/mem0/blob/HEAD/skills/mem0/references/architecture.md> · 部落格 task vs user memory：<https://mem0.ai/blog/agent-models-and-memory-first-architectures> · 論文 arXiv:2504.19413  
- Zep 時序圖：<https://arxiv.org/abs/2501.13956> · Graphiti：<https://github.com/getzep/graphiti> · 產品說明：<https://www.getzep.com/ai-agents/temporal-knowledge-graph/> · <https://help.getzep.com/graph-overview>  
- Letta memory blocks：<https://docs.letta.com/guides/core-concepts/memory/context-hierarchy/> · <https://www.letta.com/blog/memory-blocks/>  
- LangGraph Store／persistence：<https://docs.langchain.com/oss/python/langgraph/stores> · <https://docs.langchain.com/oss/python/langgraph/persistence> · <https://docs.langchain.com/oss/python/langgraph/add-memory>  
- ChatGPT Memory FAQ：<https://help.openai.com/en/articles/8590148> · Dreaming 說明（OpenAI／轉載彙整）：<https://openai.com/>（產品文「Dreaming」；第三方彙整如 The Next Input）  
- Claude Projects／個人化：<https://support.anthropic.com/en/articles/9517075-what-are-projects> · <https://support.anthropic.com/en/articles/10185728-understanding-claude-s-personalization-features>  
- Claude Code memory：<https://code.claude.com/docs/en/memory>  
- Cursor Rules：<https://cursor.com/docs/rules.md>

### 2.3 跨產品重複出現的設計規律

1. **分層**：短期（thread／session）≠ 長期（user／project）≠ 任務暫存（run）。  
2. **顯式規則 vs 推斷記憶**：CLAUDE.md／Cursor rules／Claude project instructions＝人寫；Dreaming／Mem0 抽取＝機器推斷。btai 應把前者對應「使用者確認過的 prefs」，後者最多 **hint**。  
3. **時間／失效**：Zep bi-temporal；ChatGPT 也承認舊 saved memories 易過期矛盾。  
4. **注入要有界**：Letta block limit；Claude MEMORY.md 前 200 行；LangGraph search `limit`。  
5. **不要把 raw chat 當記憶 SSOT**：Zep／附錄都偏向 episodes→facts／refs。btai trajectory 已採 **refs／hash／typed facts，不複製 raw chat／附件全文**。

---

## 3. btai 現況（研究邊界，非宣稱已交付）

| 元件 | 現況 | 與個人化的關係 |
|------|------|----------------|
| `studio_profiles` | `locale`／`timezone`／`studio_name`（ADR-0005） | **唯一**已落地的跨 session 偏好類資料；**不是**創作風格記憶 |
| Task Contract Lite | `preferences.quality_tier`／`optimize_for`／`max_credits`／`latency_preference`；每 fact 有 `source`／`authority`／`status` | **`user_memory` 已是合法 `RequirementSource`，預設 `authority: hint`、`status: provisional`** — 鉤子在，實作未接 |
| ConfirmationReceipt | 僅 server-derived ExplicitConfirmationAction | 記憶不可繞過確認升權（附錄 §B） |
| `InMemoryTrajectoryStore` | schema v1：`contract_hash`、routes、outcome、feedback；**非 durable** | 個人化「成功 Crew」的未來原料；今日不可當 production memory |
| Adaptive selector／`fast`／`highest_quality` | **deferred**（附錄 §C） | 偏好欄位可先收集，**不可**當 enforce 政策 |
| ADR-0015 | **不**永久存 country profile | 地理≠創作偏好；禁止混進 user memory |
| 附錄 H | **禁止宣稱**個人化 preference memory 已上線 | 本文遵守 |

---

## 4. Profile schema 建議：補缺槽、不過度假設

### 4.1 設計原則（對齊 Grill／task_contract／confirmation）

1. **Slot-fill，非人格敘事**：存「可填進 Contract 的欄位」，不存小說式「使用者是誰」。  
2. **Provenance 必填**：每欄 `source` ∈ {`user_stated`, `user_confirmed`, `derived_from_accepted_task`, `system_default`}；對應 Contract 時映射到 `user`／`user_memory`／`system_default`。  
3. **Authority 天花板**：來自 memory 的值進 Contract 時 **≤ hint**（或 provisional）；升 **control** 只能經 ConfirmationReceipt／使用者當回合明示。  
4. **缺省可區分**：`unset` ≠ `balanced`；不要把 system_default 偽裝成使用者選擇。  
5. **Confidence＋TTL／stale**：長期未確認或與最近 accepted task 衝突 → `stale`；Grill 可問一句，不可靜默沿用付費相關假設。  
6. **Credits 敏感欄位**：`optimize_for`／`quality_tier`／`max_credits`／職級升級 — **一律不可僅靠 memory 決定 Quote 路徑**；最多預填 UI／Grill options。  
7. **Role-forward**：可記 `preferred_tier_by_capability`（實習生／中級／高級），**禁止**記 model ID／provider。

### 4.2 建議 schema（建議 only；未實作）

```text
UserCreationProfile (per user_id, schema_version)
├── meta: updated_at, revision, memory_opt_in, last_reviewed_at
├── locale_prefs          # 已有 studio_profiles；勿重複發明
├── communication
│   ├── reply_locale_override?     # unset | en | zh-TW | zh-CN
│   └── brevity: unset | concise | detailed   # hint only
├── creative_defaults          # 全部 provisional／hint
│   ├── default_deliverable_family?  # docx | short_video | image_pack | ...
│   ├── brand_voice_notes?           # 短字串，非全文品牌書
│   ├── must_avoid_global[]          # 例如「不要浮誇行銷腔」
│   └── style_refs[]                 # artifact_ref／crew_id 指標，非 binary blob
├── execution_prefs                # Credits 敏感
│   ├── optimize_for?                # unset | lowest_cost | balanced | highest_quality | fast
│   ├── quality_tier?                # unset | economy | balanced | premium
│   ├── latency_preference?          # unset | normal | fast
│   ├── max_credits_soft_cap?        # number | unset；僅 Grill 預填
│   └── preferred_tier_by_class{}    # capability_class → intern|junior|mid|senior
├── success_index                  # 來自 trajectory／accepted tasks（未來 durable）
│   ├── recent_accepted[]            # {task_class, crew_ref?, contract_hash, at, feedback}
│   ├── preferred_crew_templates[]   # my_crew_id | official_id（加速匹配，非自動執行）
│   └── failure_watch[]              # reason_codes 高頻（供 Grill 避開重複坑）
└── privacy
    ├── store_derived_prefs: bool
    └── exclude_sessions[]           # 類似 Temporary Chat
```

### 4.3 與 Task Contract 的映射規則

| Profile 欄位 | 寫入 Contract 時 | Grill 行為 |
|--------------|------------------|------------|
| `optimize_for` 等已確認 | `source=user_memory`, `authority=hint`, `status=provisional` | 可列為 recommendation；**0 題**僅當本回合使用者已明示或 Receipt 覆蓋 |
| `must_avoid_global` | 併入 `must_avoid` 為 hint | 若與本任務衝突 → 問一句 |
| `preferred_crew_templates` | **不**寫入 Contract；只影響 planner 候選排序／UI | 仍需 build-crew CTA／Quote |
| `success_index` | 只作 retrieval 特徵 | 顯示「上次類似任務你選了…」需可一鍵改 |

**過假設禁區**：從一次 PDF 成功推「使用者永遠要 premium＋高級作家」；從 locale 推地區路由；從附件內容抽「品牌真相」升 control（附件永遠 untrusted）。

---

## 5. 風險

| 風險 | 機制 | btai 後果 | 緩解 |
|------|------|-----------|------|
| **隱私／租戶洩漏** | 跨 user namespace 錯誤、把 memory 打進 eval／log | 合規與信任崩壞 | Mem0 式 `user_id` 硬過濾；trajectory 不存 raw；opt-in；可刪可關 |
| **Stale prefs** | 「上次要快」已過時仍注入 | 錯 Crew／錯職級 | TTL；`stale` status；與最近 accepted 衝突則降權 |
| **Wrong personalization** | Dreaming 式自動合成幻覺 | 使用者覺得「平台亂猜」 | 禁止背景合成當 control；摘要頁可編輯；Temporary／opt-out |
| **Silent Credits 假設** | memory 把 `highest_quality` 當已確認 | 高 Quote、棄單、爭議帳 | Credits 欄僅預填；Capture 仍依當次 Quote；**禁止** memory→自動升職級 |
| **Authority 洗白** | `user_memory` 被標成 `control` | 繞過 ConfirmationReceipt | 維持 `fact()`：`user_memory`→hint；validator 擴充拒絕 memory→control |
| **與 Adaptive Evolution 混淆** | 個人化被宣稱成 selector／canary | 治理謊言 | 文件與 gate 分離：profile ≠ promotion control plane |
| **Geo 混入** | 把 country 當 profile | 違反 ADR-0015 | 地理只當 request 訊號，不進 UserCreationProfile |
| **Provider／模型洩漏** | 成功任務記住 model slug | 破壞 Role-forward | success_index 只存 worker_ref／role.tier／crew_id |

---

## 6. 什麼能接上「deferred durable trajectory／personalization」（不宣稱 Evolution 完成）

### 6.1 合理銜接順序（文件層建議）

```text
今日（已有）
  Task Contract provenance（含 user_memory 鉤子）
  + in-memory trajectory envelope
  + ConfirmationReceipt
       ↓ 仍 deferred
Phase A — Durable trajectory（append-only、idempotent event_id）
  只存 refs／hash／outcome／feedback（既有 MinimalTrajectoryEvent 精神）
       ↓
Phase B — Success index 物化（每 user 的 accepted／rejected 摘要表）
  非向量夢境；可 SQL／D1
       ↓
Phase C — UserCreationProfile（顯式＋derived_from_accepted_task）
  讀取僅 hint；寫入需規則（見下）
       ↓
Phase D — Grill／build-crew／Quote 檢索點接線
       ↓ 更晚、且獨立 gate
Adaptive selector／canary／preference enforce（附錄 §C）— 另案
```

### 6.2 寫入規則（建議）

| 事件 | 可寫入 profile？ | 條件 |
|------|------------------|------|
| 使用者說「以後都用…」且確認 | 是，`user_stated`／confirmed | 需明示 scope（全域 vs 此 task_class） |
| Task `feedback_status=accepted` | 是，`derived_from_accepted_task` | 只更新 success_index／弱先驗；**不**自動改 optimize_for |
| Task failed／abandoned／needs_requote | 可寫 failure_watch | 不可當「使用者喜歡失敗路徑」 |
| Planner／Worker 輸出文字 | **否** | 禁止 agent 自寫 user profile（對照 Letta 自編輯 — btai 不採） |
| Attachment 解析 | **否**升 profile control | 最多 session evidence |

### 6.3 與「Bounded Configuration Evolution」的邊界

- Evolution control plane＝**平台路由／候選策略**的記錄→評估→人工核准→shadow／canary。  
- User profile＝**單一使用者**的創作與執行偏好。  
兩者可共享 trajectory **事件格式**，但 **promotion 對象不同**；不可把「使用者 Alice 喜歡便宜」promote 成全域 selector。

---

## 7. 檢索時機建議（Grill／build-crew／Quote）

> 皆為 **suggestions only**；今日 production 未接。

### 7.1 於 Grill（釐清／options／recommendation）

**讀：**

- `execution_prefs.*`（若非 unset）→ 生成 options 的預設 recommendation（標明「依你先前設定」）。  
- `creative_defaults.must_avoid_global`／`brand_voice_notes` → 併入問題或直接列在 understanding 摘要為 **未確認**。  
- `success_index.failure_watch` → 避免重複已知坑（例如缺圖仍推純文字 PDF — 應對齊 CONTEXT capability gap 規則）。  
- `preferred_crew_templates`（同 task_class）→ 「要不要沿用你上次的 My Crew？」作 **選項**，非自動建。

**寫（保守）：**

- 本回合使用者明示的偏好 → 標記「是否記住」；預設 **記住需 opt-in 或 Profile 開關**（對齊隱私）。  
- **不**在 Grill 結束時背景 Dreaming 整段對話。

**對齊 0 題原則：** 僅當本回合已夠清楚 **或** 使用者已確認過的非 Credits 欄位；Credits／職級相關缺槽仍應可問或進 understanding 卡。

### 7.2 於 build-crew（CTA／planner 組 crew_plan）

**讀：**

- `preferred_tier_by_class` → 在 **runtime_ready ∧ geo-eligible** allowlist 內排序候選 Worker（仍 Role-forward）。  
- `success_index` 同 `task_class` 的 accepted `contract_hash`／crew 拓樸 → 作 few-shot **結構**提示（步驟型），不是貼 raw prompt。  
- Profile 中的 deliverable／must_avoid → 填進 Contract 為 `user_memory` hint。

**禁止：**

- 因 memory 跳過 `build_crew_cta`／Receipt。  
- 因 memory 選非 geo-eligible／circuit-open Worker。  
- 把官方 recipe 硬綁當「個人化完成」。

### 7.3 於 Quote

**讀：**

- `max_credits_soft_cap` → **僅** UI 警告「可能超過你常設上限」；**不**自動改 ceiling／rate-card。  
- `optimize_for`／`quality_tier` → 若仍是 hint，Quote 明細應反映 **當次 Contract**；若使用者未確認，UI 可提示「將依預設 balanced」。

**禁止：**

- Memory 觸發自動升 premium 路徑或付費 recovery。  
- Memory 觸發跨模型 silent swap（ADR-0008／0015）。  
- 因「使用者上次接受過高價」而跳過 Quote 確認。

---

## 8. 排序建議（Ranked）

| 順位 | 建議 | 為何優先 | 依賴 |
|------|------|----------|------|
| **R1** | 文件化並鎖定：`user_memory`＝hint／provisional；Credits 欄不可單靠 memory 定案 | 零工程、防未來誤實作 | 已有 `fact()` |
| **R2** | Durable trajectory（idempotent）先於任何 profile 表 | 附錄已定：經驗不可宣稱 append-only 又靜默遺失；success_index 需要事件 | D1／Queue 設計；非本切片 |
| **R3** | `UserCreationProfile` 窄欄位（execution_prefs＋opt-in＋可刪）＋ Profile UI 只讀／編輯 | 對齊 Claude profile instructions／Cursor user rules：人可審計 | R2 可並行草稿，但 derived 欄應等 R2 |
| **R4** | Grill 檢索：預填 options＋標「來自記憶／可改」 | 直接服務「補缺槽、不過度假設」 | R3 |
| **R5** | build-crew：同 task_class success 拓樸作排序提示 | 服務「快＋品質」而不暴露模型 | R2＋R3 |
| **R6** | Quote 軟上限警告 | 降棄單與帳單驚嚇 | R3 |
| **R7** | 對外「記憶摘要頁」（可刪單條） | 對齊 ChatGPT／產業預期；信任 | R3 |
| **R8** | 向量／Mem0／Zep 託管層 | 僅當 R2–R5 後仍有「長尾語意召回」證據 | 強依賴隱私審核；預設 **不需要** |

---

## 9. Do not do yet（明確清單）

1. **不要**接入 Mem0／Zep／Letta 託管記憶當 production 依賴。  
2. **不要**做 ChatGPT Dreaming 式背景合成並注入 planner system prompt。  
3. **不要**宣稱 Adaptive Evolution／個人化 memory／durable trajectory **已上線**。  
4. **不要**讓 adaptive selector／`fast`／`highest_quality` **enforce**（附錄 §C deferred）。  
5. **不要**用 memory 自動 Quote、自動 Capture、自動升職級、自動付費 recovery。  
6. **不要**永久存 country／geo 當 user profile（ADR-0015）。  
7. **不要**存 model ID／provider 進 profile 或 success_index。  
8. **不要**把 attachment／inferred 經 memory 洗成 `control`。  
9. **不要**複製 raw chat／附件全文進「長期記憶」SSOT（違反附錄 trajectory 精神）。  
10. **不要**把個人化 preference 與平台 Evolution candidate promotion 混為同一 control plane。  
11. **不要**在未有 opt-out／刪除／ToS／Privacy 條款前，對既有用戶預設開啟 derived memory。  
12. **不要**為個人化擴 ADR-0013 `DURABLE_GENERATION_CREW_IDS` 或改 Credits 帳本語意。

---

## 10. 與 Bernard 目標的對齊檢查

| 目標 | 本研究所建議路徑 |
|------|------------------|
| 忘記模型 | Profile 只記職級／capability／Crew；Role-forward |
| Workers＝模型 | 個人化改變的是「選哪類 Worker」，不是暴露模型 |
| Crew＝工作流 | success_index／preferred templates 加速組 Crew |
| 填缺槽 | Grill／Contract 用 hint 預填；確認後才 control |
| 快＋品質 | 檢索成功拓樸＋prefs；**不**靠 silent 高價捷徑 |
| Production-level | 先 durable events＋權威邊界＋可刪可關；後才語意層 |

---

## 11. 結論

業界「記憶」產品可拆成三類：**人寫規則**（Cursor／CLAUDE.md／Claude Projects）、**結構化跨 session store**（LangGraph Store、Letta blocks）、**自動抽取／時序圖**（Mem0、Zep、ChatGPT Dreaming）。  
btai 最適合的是 **人可審計的窄 profile + 未來 durable trajectory 衍生的 success index**，並已在 Task Contract 留好 `user_memory` hint 鉤子。  

**現階段正確動作是研究與契約鎖定，不是實作記憶平臺。** 任何實作切片應另開 gate，且不得與「Adaptive Evolution 完成」綁定宣稱。

---

## 12. 修訂紀錄

| 日期 | 變更 |
|------|------|
| 2026-08-08 | 初稿：OSS／產品對照、schema／檢索建議、風險、ranked／do-not-do；對齊 BAE 附錄 deferred 邊界 |
