# 實作計畫：Assistant Chat + My Crew（MVP-expand）

> **狀態**：Phase 5 A0–A5 **shipped**（2026-07-29）；A6 polish 可後置  
> **產品確認**：用戶 Yes — `/app/chats` 真 Chat assistant；Home 維持 `/app`  
> **關聯**：雪景 consumer sprint（`tasks/plan.md` / `tasks/todo.md`）**保留**；本檔為並行 MVP-expand 軌

---

## Product intent（鎖定）

| # | 決策 | 內容 |
|---|------|------|
| 1 | Clarify | Chat 釐清任務意圖 |
| 2 | Search public crews | **官方 published** + **用戶 opt-in public**；**private 排除** |
| 3 | Matches | 有命中 → 回覆列出（Role-forward；無 model ID） |
| 4 | No match → B-draft | 「Build crew」一鍵 → 有序 steps + Workers（**role+abilities**）+ prompts → 存入 My Crews |
| 5 | After draft | 可續聊編輯，或去 My Crew 頁；Tasks 之後可跑／編 AI 建的 Crew |
| 6 | Sync | **C-hybrid**：local cache + server truth；focus sync；**無 WebSocket** |
| 7 | Planner | **A-server** OpenRouter；用戶永不看 model ID；選 Worker = **W-role+abilities** |
| 8 | Billing | Assistant 用量 = **平台成本**（**不**向終端用戶扣 Credits） |
| 9 | Execution | Crew 執行仍走正常 Quote／Credits |

---

## A) OpenRouter model lock（Planner）

### Primary

| 欄位 | 值 |
|------|-----|
| OpenRouter ID | `deepseek/deepseek-v4-flash-0731` |
| Catalog logical | `lm.deepseek-v4-flash` |
| Internal Worker（建議） | `planner.assistant.deepseek-v4-flash` |
| Visibility | `internal`（consumer Markets／Edit palette **不**列出） |
| User Credits | **0**（platform-billed；不進 Quote／Wallet） |
| Cost（catalog OR 2026-07-28） | **~$0.14 / $0.28 per M** prompt／completion |
| Cost（research CSV 2026-07-26） | ~$0.094 / $0.19 per M（較舊；以 catalog `cost_basis` 為準） |
| Abilities | `structured_output: true`；text-only；1M ctx |

**Rationale：**  
- 已在 roster／catalog（`quality_inspector.junior.deepseek-v4-flash`）與 OpenRouter adapter 路徑驗證；擅長 **JSON／結構化**（與 planner 輸出形狀一致）。  
- 相對 Kimi K2.6（~$0.65 / $2.72）與 Gemini Flash Lite（~$0.30 / $2.50）明顯更便宜，適合高頻 clarify／match／draft 迴圈。  
- Planner 不需 vision；不必為雪景 Kimi 路徑加價。

### Fallback

| 欄位 | 值 |
|------|-----|
| OpenRouter ID | `google/gemini-3.5-flash-lite` |
| Catalog logical | `lm.gemini-3.5-flash-lite` |
| Internal Worker（建議） | `planner.assistant.gemini-3.5-flash-lite` |
| Visibility | `internal` |
| User Credits | **0**（platform） |
| Cost（catalog／CSV） | **~$0.30 / $2.50 per M** |
| Abilities | `structured_output: true`；PDF writer 已用 |

**Rationale：**  
- 專案內第二個已綁定、可執行的 OpenRouter 文字模型（PDF step 1）。  
- Primary 失敗／JSON parse 重試耗盡時切換；品質備援，非預設成本路徑。  
- **不**選 Qwen3.5-Flash（CSV 更便宜但 **尚未**進 `worker-catalog.json`／bindings）— 避免為 Planner 先開新 model 路線。

### Rejected for default

| Model | Why not primary |
|-------|-----------------|
| `moonshotai/kimi-k2.6` | 雪景 vision 已驗證，但貴 ~4–10×；Planner 無讀圖需求 |
| Free `:free` routes | 不穩定／佇列；平台產品路徑不宜當唯一 Planner |
| `openrouter/auto-beta` | 計價 blended／不可預測；Capture 語意也不適用 platform internal |

### Env / wiring note

- 沿用既有 `OPENROUTER_API_KEY` + `worker/src/providers/openrouter.ts`。  
- 建議擴 `response_format: json_schema`（或至少 `json_object`）於 Planner 呼叫；失敗則 fallback model + 嚴格 Zod／JSON Schema 驗證。  
- Platform usage 記入內部 telemetry／Admin Usage（可後置）；**禁止**寫入用戶 ledger。

---

## Gap vs existing

| Area | Today | Need |
|------|-------|------|
| **CONTEXT / mvp-spec** | Chats = UX 原型；**不** ship Chats API | MVP-expand：真 Assistant @ `/app/chats`；改寫 CONTEXT 表＋Language 詞條 |
| **Chats API** | `apps/web` mock（`chatSessions.ts`）；OpenAPI 明確排除 | `POST/GET` sessions + messages；server Planner turn；C-hybrid cache |
| **My Crew CRUD** | Spec 有 `POST/PATCH/DELETE /v1/crews`；**實作 = client mock**（`myCrewsStore.ts`） | D1 專用 CRUD + bootstrap 列表；kill mock |
| **Public flag** | UI mock `visibility: public\|private`；無 server 語意 | Persist `visibility`；**public search** = official published ∪ user public；private 永不入 search |
| **Public crew search** | Markets = official published only | Assistant search index／query over public set（Role-forward DTO） |
| **Planner** | 無 | A-server OpenRouter；structured JSON；catalog allowlist by **abilities** |
| **Worker pick (W)** | Consumer projection **剝離 abilities**（安全） | Planner **server-only** 讀 abilities allowlist；回用戶只 Role-forward（人名／職級／specialty） |
| **Billing** | 一切經 Quote／Credits | Assistant turns = platform cost；draft Crew **執行**仍 Quote |
| **Sync** | bootstrap + `/sync/*`（locale 等）；無 chat entity | C-hybrid：chat／crew 本地快取；focus／visibilitychange → pull server truth |
| **Snow sprint** | Task 1–11 automation green | **不刪**；本軌依賴 catalog／OpenRouter／bootstrap 基礎設施 |

---

## Architecture sketch

```
User (/app/chats)
  → local IndexedDB/cache (optimistic UI)
  → POST /v1/chats/:id/messages
       → load history (server truth)
       → Planner (OpenRouter primary→fallback)
            inputs: user text + compact public-crew index
                    + server abilities allowlist (published workers)
            outputs JSON:
              | clarify { questions[] }
              | matches { crews[] }      // public only, role-forward
              | draft_ready { summary }  // wait for Build CTA
              | (optional) edit hints after draft exists
       → persist messages; NO wallet touch
  → UI: list matches OR show 「Build crew」
  → POST /v1/chats/:id/actions/build-crew  (B-draft)
       → Planner draft steps{ order, role+abilities match → worker_ref, prompt }
       → POST internal My Crew create (draft)
       → return crew_id (Role-forward)
  → focus: GET session + GET my crews → reconcile cache
```

### How Planner sees catalog

| Layer | Sees | Never sees (to model or user) |
|-------|------|-------------------------------|
| **Server allowlist**（注入 Planner system／tool context） | published＋executable workers：`public_worker_id`／opaque ref、`role`／tier labels、`abilities`、`search_tags`／specialty、modality、短 base_prompt 摘要 | raw provider model IDs 可進 **server binding resolve**，但 **禁止**進 LLM prompt 與任何 client DTO |
| **User-facing** | 人名、職級、specialty 文案、Credits（僅執行 Quote 時）、Crew 名／desc | `logical_model_id`、bindings、canonical `animator.mid.*`、abilities 原始 JSON |
| **Match crews** | official `visibility=public` published + user crews `visibility=public` | private My Crews（含他人與自己的 private，除非「我的草稿」另軌） |

**W-role+abilities：** Planner 選 Worker 時以 abilities／tags 匹配任務；落盤 My Crew step 只存 **opaque worker_ref**（與 Edit Crew 相同），執行時再經 published snapshot resolve。

---

## Phased tasks（dependency order）

### Phase 0 — Spec lock（S）

**做什麼：** 改寫 `CONTEXT.md`（＋`plan/CONTEXT.md` 若為鏡像）、`plan/mvp-spec.md` 相關列、短 ADR 或 ADR 補丁筆記：Chats API in-scope；Assistant platform-billed；public crew 定義；Home ≠ Chats。

**Acceptance：**
- [x] CONTEXT 表不再寫「Chats = UX 原型 only／不 ship API」
- [x] 明確：Assistant ≠ 計費路徑；Execute 仍 Quote
- [x] 本檔 model lock 被引用為 Planner 預設

**Depends：** 無  

---

### Phase 1 — My Crew CRUD + public flag（L）— **blocker for B-draft** — **DONE**

**做什麼：** 實作專用 `POST/PATCH/DELETE /v1/crews`（owner-scoped）＋`/v1/my-crews`；D1 schema（steps_json、worker_refs、prompts、`visibility`、`status`）；bootstrap／列表；`apps/web` hydrate／create 走 API。

**Acceptance：**
- [x] 登入用戶可 CRUD 自己的 Crew；他人 private 404
- [x] `visibility=public` 可被標記；預設 private
- [x] bootstrap 含 My Crews 列表快照（`my_crews`）
- [x] OpenAPI 契約與測試；不經 `/sync/mutations`

**Depends：** Phase 0（可並行草案契約）  

---

### Phase 2 — Public crew search（M）

**做什麼：** Server query：official published ∪ `visibility=public` user crews；Role-forward DTO；可供 Planner 的 compact index（title、desc、step roles、tags）。

**Acceptance：**
- [x] private 永不出現在 search／Planner match 輸入
- [x] 無 model／provider 欄位外洩（同 catalog projection 精神）
- [x] 單元測試：official／public／private 三分組

**Depends：** Phase 1（user public 資料）  

---

### Phase 3 — Chats API + C-hybrid（L）— **DONE**

**做什麼：** Sessions／messages 持久化；`POST` message 觸發 Planner turn；client local cache + focus／visibility refresh 對齊 server；無 WebSocket。

**Local D1：** migration `worker/migrations/0006_chat_sessions.sql` — after pull run `npm run db:migrate:local`（remote：`npm run db:migrate:remote`）。缺表時 list 回空陣列；寫入回 `CHAT_SCHEMA_MISSING`。

**Acceptance：**
- [x] `/app/chats` 讀寫走 API；重整後訊息仍在
- [x] focus 後以 server 覆蓋衝突（server wins）
- [x] 無 Wallet／Quote 副作用
- [x] 限流／auth／ownership 測試

**Depends：** Phase 0；Planner stub 可先 echo，完整 LLM 見 Phase 4  

---

### Phase 4 — Planner service（A-server）（L）

**做什麼：**  
- Catalog seed：`planner.assistant.deepseek-v4-flash`（+ fallback Gemini）`visibility=internal`、0 user credits  
- OpenRouter call + JSON schema：`clarify`｜`matches`｜`draft_plan`  
- Primary→fallback；parse fail → 一次 repair prompt  
- Platform cost log（可先 metrics，非 ledger）

**Acceptance：**
- [x] 用戶回應與錯誤從不含 model ID
- [x] 缺 `OPENROUTER_API_KEY` fail-closed（明確錯誤，不假成功）
- [x] Golden tests：fixture transcript → 合法 JSON 形狀（mocked OpenRouter）
- [x] 不扣用戶 Credits

**Depends：** Phase 2（match 輸入）；Phase 3（message 管線）  

---

### Phase 5 — B-draft one-click（M）

**做什麼：** 「Build crew」→ server 用 `draft_plan` 建立 My Crew（ordered steps、worker_ref by role+abilities、prompts）；回 chat 卡片連到 `/app/mycrews/:id`。

**Acceptance：**
- [x] 一鍵產生 draft；出現在 My Crews  
- [x] Steps 可後續 PATCH；可進 Execute／Quote（既有路徑）  
- [x] 無匹配時才強調 Build；有匹配不強制建

**Depends：** Phase 1 + 4  

---

### Phase 6 — UI wire + polish gate（M）

**做什麼：** 接 `ChatScreen`／Home 入口導向 chats；Build CTA；match 列表；去掉假 AI 文案。UI 精修 **排在 Ready 之後**。

**Acceptance：**
- [ ] 主路徑可演示：clarify → match 或 build → My Crew →（可選）Quote  
- [ ] i18n en／zh-TW／zh-CN 關鍵字串  
- [ ] 無 mock session 當成 server truth

**Depends：** Phase 3–5  

---

## Test plan

| Layer | What |
|-------|------|
| Unit | Crew visibility ACL；public search filter；Planner JSON schema validate；opaque DTO redaction |
| Integration | Auth session → create crew public/private → search；chat message → planner mock → persist |
| Provider | Optional live：`OPENROUTER_API_KEY` + primary model JSON；fallback when primary forced fail |
| Billing | Assert assistant turn **no** ledger／reserve rows；Execute Quote still reserves |
| Sync | Two tabs／focus：server message wins over stale local |
| Regression | Snow e2e smoke 仍綠（本軌不改 snow pipeline） |

```bash
npm test -- --run worker/src/crews worker/src/chats worker/src/planner
# optional live planner:
# ASSISTANT_PLANNER_LIVE=1 npm test -- --run worker/src/planner/live
```

---

## Ready verdict（UI polish 前必須落地）

**Ready for polish when：**

1. ✅ CONTEXT／契約已改寫（Chats in-scope、platform-billed）  
2. ✅ My Crew CRUD + `visibility` 真 API（mock 移除）  
3. ✅ Public search 正確排除 private  
4. ✅ Chats API + C-hybrid focus sync  
5. ✅ Planner primary／fallback + 無 model ID 外洩 + 不扣 Credits  
6. ✅ B-draft 一鍵寫入 My Crews  

**可後置：** Admin Usage 儀表、chat 搜尋／分頁豪華 UX、多模態附件、WebSocket、訂閱。

**非本軌：** 雪景／PDF sample 重做、Marketplace、用戶自建 Worker CRUD。

---

## Locked decisions (this plan)

1. **Planner primary** = `deepseek/deepseek-v4-flash-0731`；**fallback** = `google/gemini-3.5-flash-lite`  
2. Internal catalog workers `planner.assistant.*`；0 user credits；platform cost  
3. Sync = C-hybrid；no WebSocket  
4. Worker selection = W-role+abilities（server）；user = Role-forward only  
5. B-draft = one-click My Crew draft；execution = normal Quote path  
