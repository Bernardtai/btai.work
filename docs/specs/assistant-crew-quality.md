# Spec：Assistant Crew 品質強化（Intent → Plan → Execute）

> **狀態**：SPEC（2026-08-01）— 可審查契約；實作依本檔 + `tasks/plan-assistant-crew-quality.md`  
> **約束**：任意語言；禁止以特定語言關鍵字硬編碼意圖或 production flow；LLM 可規劃，伺服器永遠驗證；LLM 不直接決定付費 side effects  
> **關聯**：`CONTEXT.md`、`plan/mvp-spec.md`、ADR-0004／0006／0008、`tasks/plan-deepseek-planner-general-quality.md`

---

## 0. Assumptions

1. MVP crew_plan 維持 **sequential** artifact handoff（不並行）。
2. Grill → confirm → draft → Quote／Task 既有 API／UI 契約盡量不變（相容）。
3. `SessionBrief` V2 goals／deliverables 已是語意軸；本輪引入正規 **`IntentBrief`** 作為 typed 契約（可從 SessionBrief 投影）。
4. Production planner = OpenRouter DeepSeek primary → Runware fallback；mock／test 僅能注入 **scripted adapter**。
5. Workspace 可能無 git；不 commit／push；保留未提交變更。

---

## 1. Objective

讓 Assistant 在任意語言下穩定完成：釐清真實意圖 → 依當下 Worker catalog 動態規劃 → 逐步執行與可追蹤 recovery，且：

- 不以中／英／日等關鍵詞 regex 決定 flow；
- 不支援時誠實 `capability_gap`（禁止 silent downgrade／silent paid recovery）；
- 用戶永不看到 provider／model ID。

成功標準見 §8 Acceptance。

---

## 2. Three deep modules

```
User NL (+ attachments)
        │
        ▼
┌───────────────────────────┐
│ A. IntentInterpreter      │  → IntentBrief (typed, language-agnostic)
│    + GrillPolicy          │  ≤1 Q／turn；options + recommendation
└─────────────┬─────────────┘
              │ confirmed IntentBrief
              ▼
┌───────────────────────────┐
│ B. CrewPlanner (LLM)      │  catalog capabilities only
│    + PlanVerifier (server)│  schema + gate + handoff graph
└─────────────┬─────────────┘
              │ verified crew_plan
              ▼
┌───────────────────────────┐
│ C. ExecutionEngine        │  StepContext／WorkerInstruction
│    + RecoveryPolicy       │  classify → retry budget → ask before paid
└───────────────────────────┘
```

### A — IntentInterpreter / GrillPolicy

**Interface（小）**

```ts
interpret(input: {
  userText: string;
  history: Message[];
  attachments?: InputArtifactRef[];
  prior?: IntentBrief | null;
  workerCapabilityHint?: WorkerCapabilitySummary[]; // role-forward only
}): Promise<IntentTurnResult>
```

**IntentBrief（語言無關）**

| Field | Meaning |
|-------|---------|
| `goal` | 使用者要達成什麼（語意字串，非語言關鍵詞分類） |
| `deliverable` | 正規 id：`pdf` \| `image` \| `video` \| `markdown` \| `text` \| … |
| `deliverables[]` | 可多選 |
| `constraints` | word_count / pages / duration / image_count / format / … |
| `input_artifacts[]` | `{ kind, asset_id?, mime?, role }` |
| `quality_bar` | 驗收期望（可選） |
| `unknowns[]` | 未決欄位 id |
| `confirmation` | `{ ready: boolean; confirmed: boolean }` |
| `goals` | 非互斥 modalities（research/text/image/video/document/transform） |
| `confidence` | 0..1；&lt;0.65 必須 Grill |

**GrillPolicy invariants**

- 每題：`question` + `options[2–5]` + `recommendation`。
- 已明確 → 0 題（可直接進 confirm 或 draft）。
- 模糊／缺關鍵限制 → 只問相關一題。
- 禁止用語言關鍵詞決定「問什麼」；問什麼由 `unknowns` + capability gaps 決定。

### B — CrewPlanner / PlanVerifier

**CrewPlanner interface**

```ts
plan(input: {
  brief: IntentBrief;           // confirmed
  catalog: WorkerCapabilityContext[];
  costHints?: CostHint[];       // opaque; quality-first
}): Promise<PlannerPlanResult>  // crew_plan | capability_gap | need_clarification
```

**WorkerCapabilityContext（catalog-derived）**

- 僅 `active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open`。
- Role-forward：`worker_ref`（opaque）、role_title、tier、modalities、io_contract、search_tags、abilities（已剝離 model/provider）。
- **禁止**把 raw provider／model ID 塞進 planner prompt 的 user-visible 路徑或 consumer DTO。

**PlanVerifier invariants（fail-closed）**

1. Schema 驗證（Zod／JSON schema）。
2. 每步 `worker_ref ∈` allowlist 且仍 runtime-ready。
3. `reads`/`writes` 閉合；首步 inputs ⊆ seed（`user_input` + 已知 attachments）。
4. 每步至少一個 write；無孤兒 artifact；順序合法。
5. soft ≤4／hard ≤20；prompt 長度與 injection 掃描。
6. 不支援 → `capability_gap`；**禁止** silent 降成純文字 PDF／略過缺 designer。

**Production vs test**

| Path | Allowed |
|------|---------|
| Production | LLM planner + semantic skeleton from **typed goals** + PlanVerifier |
| Production fallback | fail-closed Grill／`capability_gap`／`PLANNER_UNAVAILABLE` — **禁止** keyword PDF/I2I/I2V override |
| Test／MOCK | **scripted planner adapter** 注入 IntentBrief→plan；fixture 可住在 `*.test.ts`／`test-fixtures/`，不得污染 production 模組 |

### C — StepContextBuilder / RecoveryPolicy

**WorkerInstruction（每步最小充分）**

```ts
{
  step_index: number;
  goal: string;
  input_artifacts: { id: string; mime?: string; summary?: string }[];
  output_contract: { writes: string[]; expected_mime?: string };
  constraints: string[];
  acceptance: string[];
  prior_step_summary?: string;  // 短摘要，非整段聊天
  prompt: string;               // 具體、可追蹤；含 delimiter 區隔 user data
}
```

**禁止**：把整段聊天、secrets、provider keys 塞進 Worker。

**ExecutionError classification**

| Class | Semantics |
|-------|-----------|
| `retryable` | 暫態；可在 budget 內重試 |
| `provider` | 供應商失敗／逾時 |
| `capability` | Worker 不可用／circuit-open／未 ready |
| `validation` | schema／handoff／prompt／MIME |
| `credits` | 不足／Quote 失效 |

**RecoveryPolicy**

- 安全 retry budget（有上限）。
- 需付費 recovery（新 Quote／swap／replan）**前必須詢問使用者**。
- 失敗 → Release 未用 Credits；保留可重用 Artifact checkpoint。
- 禁止 silent paid recovery。

---

## 3. State transitions

```
empty → grilling → confirming → planning → planned → quoting → running
                                                              ├→ succeeded
                                                              └→ failed → recovery_offered → (retry|swap|replan|abort)
```

- `grilling`：有 unknowns 或 confidence&lt;threshold。
- `confirming`：brief 完整、未 confirmed。
- `planning`：confirmed；Planner+Verifier。
- `planned`：My Crew persisted；可 Start。
- Assistant 回合 **不**動 Wallet；執行才 Quote→Reserve→Capture／Release。

---

## 4. Failure semantics

| Failure | User-visible | Side effects |
|---------|--------------|--------------|
| Intent unclear | Grill 1 題 | 無 Credits |
| Catalog gap | `capability_gap` 文案＋可選替代問句 | 無 Credits；不建假 plan |
| Malicious／invalid plan | 拒絕；安全 Grill 或 gap | 不 persist |
| Provider mid-run | classified error + recovery offer | Release；保留 artifacts |
| Credits short | credits class message | 不 Start／不 silent retry |

---

## 5. Observability

- Planner attempts sink（既有 `planner_attempts`）：operation、outcome、latency；**不**記用戶全文 secrets。
- Task events：step start／succeed／fail + failure class。
- UI：Role-forward only；leak 正則回歸（deepseek／runware／…）。

---

## 6. Inventory — hardcoded routing（現況 · adversarial 後）

| Location | Role today | Target / Status |
|----------|------------|-----------------|
| `test-fixtures/keyword-intent.ts` `wants*`／`extractBrief*`／`applyExplicit*`／`maybeDeterministic*` | **TEST-ONLY** | Production import graph 禁止；`session-brief` 同名 export 會 throw |
| `createPlannerStub`／`scripted-planner`／`openrouter-planner` | draft | 一律經 `finalizeCrewDraftPlan`（strict→enrich→verify） |
| `compileSemanticSkeleton` | goals→topology | **保留**（語言無關） |
| `listPlannerWorkerContext` | runtime gate | **保留** |
| `plan-verifier` | handoff＋availability／MIME／circuit | **強化**（P1-6） |
| `execution-errors` → `tasks/service` | recovery | **已接線**（P0-2） |
| Mock gate | `isMockAiProvidersEnabled` | 僅 `development`\|`test` + 顯式 flag |

### 6.1 Adversarial P0／P1 契約增補（2026-08-01）

1. **誤導詞**：題材含「短影片／video」不得因 keyword 改 deliverable；僅 typed goals。  
2. **Draft pipeline**：缺 `reads[]`/`writes[]` → reject（不可發明）。  
3. **Recovery**：`retry_same` 僅無額外付費且 idempotent；新 Quote → `ask_user`；release reserved；checkpoint 保留。  
4. **capability_gap options**：禁用 `text-only` 隱式清 image；用 `ack_capability_gap`／`confirm_downgrade_no_images`。  
5. **confidence &lt; 0.65** → 強制 Grill（rewrite `no_match`）。  
6. **Fixture**：exact `userText`／`__FIXTURE__:key` only；禁止 startsWith。  
7. **USER_DATA**：delimiter escape；enrich 後才可執行。  
8. **GET /v1/tasks**：cursor pagination；ownership；不回全量 artifact ids。  
9. **Multilingual**：scripted exact ≠ live robustness；報告須誠實降分。  
10. **asset_ids（P1-12）**：session／message／Quote／Task 一等 typed 欄位；API ownership／MIME／數量上限；PlanVerifier `initialAvailableFromAssetIds`；production 新寫入禁止依賴 `asset:` 字串（legacy dual-read only）。  
11. **Mid-step fail**：scripted-mock seam 可注入 step≥2 provider failure；UI／API 須可行動 recovery；reserved=0；checkpoint 可讀；禁止 silent re-quote。

---

## 7. Rollout phases

| Phase | Scope | Exit |
|-------|-------|------|
| P0 | Spec + IntentBrief + PlanVerifier + scripted adapter seam | Unit green |
| P1 | Production 去 keyword flow；stub→brief/scripted；StepContext／Recovery class | Focused + multilingual tests |
| P2 | UI P1 完成／下載；**asset_ids handoff（已落地）**；Playwright mock E2E＋mid-fail | A–G + mid-fail mock PASS |
| P3 | Live smoke（mock off + keys） | 1–2 cases or BLOCKED |

---

## 8. Acceptance criteria

1. 同一意圖：繁中／英文／粵語／至少一日文（或非拉丁）→ 同型 IntentBrief／可行 crew capability（scripted 或 LLM fixture）；production code 無語言專屬關鍵詞決定 flow。
2. 模糊 → Grill；明確 → 0 題可達 confirm；缺限制只問相關題。
3. Worker unpublished／circuit-open／¬runtime_ready → 不可選；availability 變則 plan context 變。
4. Multi-worker handoff（writer→designer→assembler 或 catalog 等價）reads/writes 正確；惡意 plan 被拒。
5. Provider failure／retry budget／credits release／idempotency 有強斷言。
6. Playwright mock：NL Grill → plan → Start → Artifact → Credits；無 model leak。
7. Production readiness 分三層報告：contract-ready／mock-E2E-ready／live-ready。

---

## 9. Commands

```bash
npx vitest run worker/src/planner worker/src/chats worker/src/crews/recovery.test.ts
npx playwright test e2e/assistant.mock.spec.ts e2e/assistant-api.mock.spec.ts --project=chromium-mock
# live only when MOCK_AI_PROVIDERS unset and keys present:
PLAYWRIGHT_LIVE=1 npx playwright test e2e/assistant.live.spec.ts
```

---

## 10. Boundaries

**Always：** server verify plans；role-forward；fail-closed gaps；tests before claim ready。  
**Ask first：** 改 Credits 公式、公開 API breaking change、新 provider。  
**Never：** commit secrets；production keyword flow；silent paid recovery；expose model IDs。
