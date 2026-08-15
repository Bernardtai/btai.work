# Cloudflare-first 最終工程方案（gap-filling）

> 狀態：**最終研究／實作規格**（本檔為 cloudagent 包的執行 SSOT；**本回合不實作程式、不 commit**）  
> 日期：2026-08-14  
> HK 可用性 SSOT：[hk-model-probe.md](./hk-model-probe.md)  
> 前身計畫：[changeworker.md](./changeworker.md)（裁決與分期仍有效；細節衝突以**本檔**為準）  
> 對照：[geo-hosted-models.md](./geo-hosted-models.md) · [model-tier-mapping.md](./model-tier-mapping.md) · [pdf-and-qc.md](./pdf-and-qc.md)

---

## 0. 已鎖定裁決（無新證據不得推翻）

| # | 裁決 |
|---|------|
| 1 | **維持** ADR-0008 Worker 設計（角色＋單一 logical model＋多 provider bindings）。新增 provider `workers-ai`，官方文字 **Cloudflare-hosted `@cf/` 當 primary**。 |
| 2 | **HK**：2026-08-14 本機住宅網（`loc=HK` `colo=HKG`）live probe：**推薦 `@cf/` 文字模型全部 USABLE，GEO_BLOCK = 0**。官方 Cloudflare-first **可走**。不是資料落地（Workers AI ✘ Regional Services）。 |
| 3 | 官方文字預設：**`writer.mid.glm-4.7-flash`** → `@cf/zai-org/glm-4.7-flash`（HK **691 ms** USABLE）。**不要**把 `glm-5.2`／Kimi 當官方預設。 |
| 4 | intern **0 Credits**：維持 OpenRouter `:free`。**禁止** intern worker 綁付費 `@cf/`（會抬高 max-cost basis）。 |
| 5 | 影片 I2V／T2V ＋ 官方成品插圖 Seedream：**維持 Runware**。無 hosted `@cf/` 影片；無 Seedream `@cf/`。 |
| 6 | `document_assembler.utility.local` **維持 local_tool**（`bindings: []`）。 |
| 7 | 專案 `.env` 的 `CLOUDFLARE_API_TOKEN` **沒有** Workers AI 權限 → `/ai/run` **401／10000**。本探測實際用 wrangler OAuth（`ai (write)`）。**整合缺口**：生產／dev token 必須另建 **Account → Workers AI → Edit**。 |

Role-forward 不變：用戶只見人名＋職級＋Credits；**永不**露出 `@cf/`／OpenRouter model ID（ADR-0008、CONTEXT、`planner/validate.ts` 已有 leak 正則）。

---

## 1. 建立 Crew：誰在何時挑哪個 Worker

兩條路徑**都**選 **Worker SKU**（`{role}.{tier}.{logical_model_slug}`），不是選 provider。Provider 是該 Worker 的 `bindings[].priority`。換官方 `worker_id` ＝換員工，必須走 ADR-0011／0012 Launch Standard，**禁止**執行期把 Gemini worker 偷偷改打 GLM。

### 1.1 平台建立／改官方 Crew（永遠「夠用」＋ Cloudflare-first）

**誰做：** Admin catalog draft→publish（人）＋未來 helper（靜態排序，**不是** runtime 靜默換模）。  
**權威：** `plan/worker-catalog.json` `crews[].steps[].worker_id`；換模後重跑 `npx tsx scripts/official-crew-lifecycle-check.mts`。

**Picker 演算法（人工／helper，發布前）：**

```
for each official step:
  cap = capability_class(step)   # writer | researcher | qi | designer | animator | local_tool | …

  if cap in {document_assembler, text_normalizer, image_converter, video_processor}:
      pick existing local_tool   # 永不綁 workers-ai

  else if cap in {graphic_designer, image_editor, image_extender} AND quality == official_product:
      keep Runware Seedream / Riverflow / outpaint
      # 禁止把 flux-1-schnell 寫進官方成品步驟

  else if cap in {animator, video_generator}:
      keep Runware Seedance     # 2026-08-14 無 @cf T2V/I2V

  else if cap is TEXT and hosted_good_enough exists:
      pick NEW worker_id on glm-4.7-flash (or qwen3 junior)
      bindings: workers-ai p1; dual-bind OR/RW ONLY if same logical_model_id
      NEVER glm-5.2 / kimi-* / gpt-oss-120b / gemini as official default

  else if cap is VISION_TEXT (need to see an image):
      pick writer/researcher on gemma-4-26b-a4b-it (official)
      llama-4-scout = 備選（Llama 授權另核）
      kimi vision = 用戶 SKU only

  intern.zero is NEVER an official paid-path step
```

「夠用」操作定義（文字）：能穩定產出 Markdown 結構、跟隨用戶語言、不發明 provider 名、通過該 Crew 的 semantic gate。HK 證據：`glm-4.7-flash` 691 ms USABLE。

**官方 12 Crew 改綁（不發明第 13 個 id）：**

| Crew | 今日 catalog `worker_id` | 改後（官方 picker 輸出） |
|------|--------------------------|--------------------------|
| `official.structured-pdf-studio` | `writer.mid.gemini-3.5-flash-lite` → Seedream → assembler | **`writer.mid.glm-4.7-flash`** → Seedream → assembler |
| `official.structured-illustrated-pdf` | 同上 | 同上；**pipeline 必須改讀 Quote bindings**（今日 live 硬打 RW DeepSeek） |
| `official.qa-polished-brief-pack` | Gemini writer → QI DeepSeek → assembler | writer glm → **`quality_inspector.junior.glm-4.7-flash`** → assembler |
| `official.research-brief` | researcher DeepSeek → writer Gemini | researcher glm → writer glm（兩步仍分開） |
| `official.social-post-pack` | 文字＋Seedream | 文字 CF；圖 Seedream |
| `official.brand-visual-draft` | 文字＋圖 RW | 文字 CF；圖 Seedream／Riverflow **維持** |
| `official.idea-to-video-concept` | RW DeepSeek brief → Seedream → Seedance | **brief／shot plan → CF**；圖＋I2V **維持 RW** |
| `official.snow-scene-short` | 內鏈 kimi vision ＋ Seedream ＋ Seedance | vision 可評估 Gemma-4／Scout；**I2V 維持 Seedance** |
| `official.photo-restyle-size-pack` | Riverflow | **維持 RW**（ADR-0013 durable 試點） |
| `official.mobile-wallpaper-outpaint` | RW outpaint | **維持** |
| `official.document-intelligence` | `text_normalizer.utility.local` | **維持 local**；OCR 另見 §4 |
| `official.short-video-mux` | `video_processor.utility.local` | **維持** |

**禁止：** 把 `@cf/zai-org/glm-4.7-flash` 塞進現有 `writer.mid.gemini-3.5-flash-lite`（不同 logical model；ADR-0008 fallback＝同模型）。官方模板改 **新** `worker_id`。Gemini worker **保留**給用戶自選（asia_primary denylist 含 `gemini`，ADR-0015）。

### 1.2 用戶建立 Crew（Assistant draft ＋ Edit Crew）

**路徑 A — Assistant 排出 My Crew**（`worker/src/planner/deterministic-draft.ts`）

今日 `pickWorker`＝allowlist **第一個**符合 predicate 的人，**沒有**「優先 `@cf/`／最低 Credits」排序。allowlist 來自 `listPlannerWorkerContext`：`active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open ∧ geo-eligible`，順序＝catalog 出現序。

**改後：當 draft 選文字作者／研究員／QI 時，在既有 predicate 之上加 `preferOfficialDefault`：**

```
candidates = allowlist.filter(predicate)
rank(w):
  1. logical_model_id == 'glm-4.7-flash'          # 官方夠用
  2. geo_profile.asia_safe == true
  3. has binding provider=='workers-ai' priority==1
  4. lower estimated Credits (rate card)
  5. catalog order (stable)
NEVER auto-pick: intern (unless user asked 0 Credits)
NEVER auto-pick: kimi / glm-5.2 / gemini / gpt-oss-120b
NEVER auto-pick: flux-schnell as Seedream substitute
```

`pickTextAuthor`／`pickResearcher` 改為 `candidates.sort(rank)[0]`，不是 `allowlist.find`。影像／影片 predicate **不變**（仍第一個健康 Seedream／Seedance）。組裝員仍 `isPdfAssembler`。

**路徑 B — 用戶 Edit Crew／Markets 手選**

UI 只露人名＋職級＋Credits（CONTEXT「Worker 選擇：職級 only」）。用戶**可以**選貴 SKU：

| 用戶看到（例） | 實際 `worker_id` | 何時出現 |
|----------------|------------------|----------|
| 中級作家 · N Credits | `writer.mid.glm-4.7-flash` | **預設建議**（夠用） |
| 中級作家（另一人） | `writer.mid.deepseek-v4-flash` | 可選 |
| 中級作家（geo-fragile） | `writer.mid.gemini-3.5-flash-lite` | 可選；asia_primary Quote 可能 `WORKER_GEO_UNAVAILABLE` |
| 中級開發 · 高 Credits | `developer.mid.kimi-k2.7-code` | 用戶自選貴 SKU；可 dual-bind CF p1＋OR p2（rate＝max×2，**可能漲價**，必須職級價溝通） |
| 實習生 · 0 Credits | `clerk.intern.gpt-oss-20b-free` 等 | **只** OR `:free` |

Swap／recovery 同樣 role-forward：`failure-envelope.ts` 的 `candidate_options` 只含 opaque `worker_ref`＋`role_label`＋Credits（`apps/web/.../recoveryOffer.ts` 已對齊）。

### 1.3 Planner 平台帳（不扣用戶 Credits）

今日：`planner.assistant.deepseek-v4-flash`，硬編碼 `PLANNER_PRIMARY_MODEL`／`PLANNER_RUNWARE_MODEL`（`planner/types.ts`、`openrouter-planner.ts`）。DeepSeek ≠ GLM → **必須新** `planner.assistant.glm-4.7-flash`，不可在 DeepSeek planner 上掛 GLM binding。舊 DeepSeek planner 留作平台 fallback worker。換模後重跑 `npx tsx scripts/assistant-official-tools-eval.mts`。

---

## 2. 執行時選 binding：速度 vs 預算（具體演算法）

### 2.1 HK 延遲當證據（不是產品 SLA）

來源：[hk-model-probe.md](./hk-model-probe.md) §3.1，本機→`api.cloudflare.com` RTT（含 GPU），短 `max_tokens: 16`：

| `@cf/` | latency | 官方角色 |
|--------|---------|----------|
| `llama-3.2-3b-instruct` | 375 ms | **不用**（太小，非官方預設） |
| `qwen3-30b-a3b-fp8` | 476 ms | junior 候選 |
| `glm-4.7-flash` | **691 ms** | **官方 writer／QI／planner 首選** |
| `gpt-oss-20b` | 1114 ms | QI escalate／輕量 reasoning；**不是** intern |
| `llama-4-scout` | 1167 ms | vision 備選 |
| `kimi-k2.6` | 1533 ms | 用戶貴 SKU |
| `glm-5.2` | 914 ms | 用戶貴 SKU；本付費帳 USABLE，官方不要 |
| `gemma-4-26b-a4b-it` | 3696 ms | 需看圖時 |
| `flux-1-schnell` | 2104 ms（1 step） | 草稿圖 SKU；**不可**靜默取代 Seedream |

對照：今日 live 官方 pipeline 為躲 Gemini region-403 **硬編碼 Runware `deepseek:v4@flash`**，再加 OpenRouter 一跳——這是體感慢的主因，不是 glm 不夠快。

預算（僅 CF 單綁、2× markup，[model-tier-mapping.md](./model-tier-mapping.md)）：glm-4.7-flash **10.00 / 66.67** Credits per 1k in/out vs 現況 Gemini mid **50 / 416.67**。公式 SSOT：`worker/src/catalog/credit-rate.ts`。

### 2.2 今日程式（必須改）

| 函數 | 檔案 | 今日行為 | 缺口 |
|------|------|----------|------|
| `pickPreferredBinding` | `worker/src/execute/resolve.ts` L101–108 | 先找 `provider==='openrouter'`，否則才 `priority` 第一個 | **硬特權 OpenRouter**；CF p1 會被忽略 |
| `runLaneB` candidates | `worker/src/execute/dispatch.ts` L277–293 | **只**組 OpenRouter 清單，再 `crossProviderFallbackBindings`（僅 `runware`／`siliconflow`） | 若 preferred 不是 OR，candidates 可能空 → `BINDING_MISSING`。**`workers-ai` 根本進不了迴圈** |
| `executeText` | `worker/src/providers/registry.ts` L788–832 | 只認 `openrouter` \| `runware` \| `mock` | `workers-ai` → `PROVIDER_UNSUPPORTED` 或 **mock fallback**（live 禁止） |
| `TextProviderName` | `worker/src/providers/text/types.ts` | `'openrouter' \| 'runware'` | 缺 `'workers-ai'` |
| 官方 pipeline | `worker/src/providers/*-pipeline.ts` | 寫死 `RUNWARE_WRITER_MODEL`／Gemini | 繞過 catalog `bindings[].priority` |
| catalog `providers` | `plan/worker-catalog.json` L5–8 | `["runware","openrouter"]` | 缺 `workers-ai` |
| wrangler | `wrangler.jsonc` | **無** `ai` binding；`ATTACHMENT_TO_MARKDOWN=off` | `env.AI` 不存在 |

`isSameLogicalModel`（dispatch.ts L249–266）目前對「已出現在該 worker `bindings[]` 的 binding」一律 `true`——這對 ADR-0008 是對的（catalog 已授權）。真正的洞是 **candidates 集合不含 CF**。

### 2.3 目標演算法（Lane B ＋ 官方 pipeline 共用）

輸入：Quote snapshot 已 geo-filter 的 `allowed_bindings`（沒有 Quote 時＝catalog `worker.bindings` 再跑同一 geo filter）。

```
function orderBindings(bindings):
  return sort by (priority ASC, cost_basis_usd_per_m_prompt ASC)

function executeTextStep(worker, bindings):
  attempted = []
  for b in orderBindings(bindings):          # 不再特赦 OpenRouter
      if b.provider == 'workers-ai' and not env.AI:
          fail_attempt WORKERS_AI_BINDING_MISSING
          continue                           # 同模型下一 binding；禁止 mock
      try:
          result = withTimeout(adapter(b), LLM_PROVIDER_TIMEOUT_MS=35s)
          return result                      # 成功即停
      catch e:
          attempted.append(b, e)
          if is_capacity_or_retryable(e):    # CF 429/3040, 5xx, timeout
              continue                       # 同 logical model only
          if is_region_block(e):             # 403 region / partner geo
              continue
          if is_auth(e):                     # 401/10000 token
              break as AUTH_FAIL             # 不要假裝下一家能修 token
          continue
  if any region and no success:
      return WORKER_GEO_UNAVAILABLE + NEEDS_REQUOTE
  return PROVIDER_EXECUTE_FAILED (attempted in details; consumer-sanitized)
```

**Priority 慣例（catalog 寫入時，不是 runtime 再發明）：**

| Worker 類型 | p1 | p2+ | 備註 |
|-------------|----|-----|------|
| 官方文字（glm-4.7-flash 等 **僅 CF 有同權重**） | `workers-ai` `@cf/…` | **不要**假 Dual-bind DeepSeek／Gemini | 429 → fail closed／requote；**禁止**換模 |
| 同權重存在於 OR／RW（例 Kimi、部分 DeepSeek） | `workers-ai` | `openrouter` then `runware` | rate basis＝**最貴** binding ×2 |
| intern `*.intern.*-free` | `openrouter` `:free` | 可有 RW **付費** failover（現況部分 intern 已如此） | **禁止**加付費 `@cf/` |
| Seedream／Riverflow／Seedance | `runware` | — | 不綁 workers-ai |
| local_tool | `bindings: []` | — | Lane A |

**Retryable vs fail-closed（Workers AI HTTP）：**  
來源：<https://developers.cloudflare.com/workers-ai/platform/errors/> （retrieved_at 2026-08-14）

| 現象 | CF code | 行為 |
|------|---------|------|
| Out of capacity | **3040** HTTP **429** | 同模型下一 binding；全敗 → `PROVIDER_EXECUTE_FAILED`／requote。**不**換 glm→kimi |
| Daily neurons 用盡 | **3036** HTTP 429 | 同上；付費帳較少見 |
| Paid-plan 模型（Kimi／glm-5.2）Free 帳 | **5035** HTTP 403 | 該 binding ineligible；不是 geo。官方預設不用這些模型 |
| Deprecated Gemma-3 | **5018** HTTP 403 | **勿新綁**（HK probe DENIED） |
| Token 無 Workers AI | **10000** HTTP 401 | `WORKERS_AI_AUTH` fail closed。**整合缺口**見 §6.1 |
| Gemma-7b 無路由 | **7000** HTTP 400 | 勿綁 |
| klein 要 multipart | **5006** HTTP 400 | 未探；非官方 default |
| 5xx | — | 同模型下一 binding 一次；不要無限 Queue 重送同一推論 |

`LANE_B_REGION_FALLBACK_MODELS` 保持 `[]`（ADR-0015）。**永不** silent cross-model swap。

### 2.4 官方 pipeline 必須改讀 catalog（比加 adapter 更急）

今日 `executeTask`（`worker/src/tasks/service.ts` L1133–1184）對 12 個 official id **走專用 pipeline**，不走 Lane B。因此只修 `pickPreferredBinding` **救不了** PDF／QA／idea brief。

目標介面（所有 `*-pipeline.ts` 文字段）：

1. 從 Quote `allowed_bindings` 依 §2.3 試。
2. `workers-ai` → `env.AI.run(provider_model_id, { messages, max_tokens, … })`。
3. 否則既有 OR／RW text adapter。
4. 刪除 live primary 的 `RUNWARE_WRITER_MODEL`／`OPENROUTER_WRITER_MODEL`（test fixture 可留）。

涉及：`proposal-pipeline.ts`、`illustrated-pdf-pipeline.ts`、`qa-brief-pipeline.ts`、`knowledge-brief-pipeline.ts`、`idea-to-video-pipeline.ts`（僅 brief）、`social-post-pipeline.ts`、`brand-visual-pipeline.ts`（文字段）。雪景 I2V／Seedream **維持** `submitAndPoll*`。

---

## 3. 等待與「真結果」：防止卡住

### 3.1 今日實際等待迴圈（code）

```
Start Run
  → POST Quote/Reserve → enqueue TASK_QUEUE
  → consumer processTaskQueueMessage
       ├─ GENERATION_ORCHESTRATOR=on AND photo-restyle
       │     → GenerationWorkflow (submitOnce / sleep / checkOnce)  # ADR-0013
       └─ else executeTask + withTimeout(TASK_WALL=12m)
            ├─ official.* → *-pipeline.ts (常內含 submitAndPoll 10–15m)
            └─ My Crew → executeCatalogWorker (Lane A 30s / Lane B 90s / media 10m)
  → Chat UI pollExistingTask: GET /task every CHAT_TASK_POLL_MS=1500ms
       until terminal OR CHAT_TASK_POLL_MAX_MS=13m
  → succeeded → load artifacts → creditRefresh(soft)  # 僅 succeeded
  → failed → HITL recoveryOffer（禁止 auto-chain）
```

常數來源：`worker/src/execute/timeouts.ts`、`apps/web/src/components/chat/crewRunHelpers.ts`、`wrangler.jsonc` queues `max_retries: 5` `retry_delay: 30`。

`withTimeout` **不會取消**底層 fetch（註解：Workers 未全面接 AbortController）。逾時後 GPU／Runware job **可能仍在跑**。

Session：`run_context.last_task_id` 可 rehydrate（`chatSessions.ts`）。MVP **無 WebSocket**（CONTEXT）。

### 3.2 今日卡住／假失敗風險（對照 code）

| ID | 卡住模式 | 證據 | 後果 |
|----|----------|------|------|
| S1 | 影片 poll 預算 **15m**（`RUNWARE_VIDEO_POLL` 90×10s）＞ task wall **12m** | `runware.ts` L15–16；ADR-0013 | 假 `TASK_TIMEOUT`＋**Release 訂金**，provider 可能仍在跑 |
| S2 | Durable **僅** `official.photo-restyle-size-pack`；flag **預設 off** | ADR-0013；`wrangler.jsonc` `GENERATION_ORCHESTRATOR=off` | snow／idea／illustrated 全走 S1 級 long poll |
| S3 | Client 13m 到點 → **本地**標 failed，**不**改 server | `ChatScreen.tsx` `pollExistingTask` | UI 以為死了；server 可能仍 running；reload 才對 |
| S4 | Client `getTask` 網路錯 → 立即 UI failed | 同檔 catch | 瞬斷＝假失敗 |
| S5 | Lane B 無 heartbeat；整步 90s 內失敗才寫 step | `dispatch.ts` | 長 OR 呼叫期間 UI 只見「第一人 running」 |
| S6 | 官方 pipeline 繞過 bindings | `proposal-pipeline.ts` 等 | CF 加了也打不到；仍慢／仍可能 403 |
| S7 | `executeText` 未知 provider → mock（若 `allowMockTextFallback`） | `registry.ts` L829–831 | **假結果**當真；live 必須 `allowMockTextFallback: false` 且缺 CF → 明示錯 |
| S8 | Queue retry：`executeTask` 未寫 terminal 就丟 | `queue/consumer.ts` L149–167 | 可能 **重複送** 同一推論（雙扣／雙圖） |
| S9 | 成功但無 artifact → `task.downloadPending` | `ChatScreen.tsx` settleFromTask | 用戶以為沒做完 |
| S10 | `creditRefresh` 只在 `succeeded` | `creditRefresh.ts` | failed／cancelled 不刷新；正確（未 Capture）。若 Capture 後才 fail 的路徑需另核 ledger |
| S11 | CF 401／無 `env.AI` 未分類 | 無 adapter | 靜默 OR 或 mock |
| S12 | 無 Workers AI webhook | CF `env.AI.run` 為同步 | 文字路徑不需要 webhook；**不要**為 glm 建假 async job |

S1／S2 是 ADR-0013 已記錄的 long-media 洞；本方案 **不**宣稱 Cloudflare-first 文字能修好影片卡住。文字改 CF 後，官方 PDF／QA 應在 **數秒～數十秒**內終態（HK glm 691 ms＋組裝），13m client cap 不再是文字主風險。

### 3.3 目標：wait loop 做 Y；卡住若 Z 則加 W

**當 job 跑時：**

1. Queue ack 前把 Task `running`（已有）。
2. **每個 provider 嘗試**寫 `task_events`：`provider.attempt`（provider 名可內記；consumer envelope 仍 sanitize）。
3. **Heartbeat：** 每 15s 或每次 poll tick 更新 `tasks.updated_at` ＋（media）`provider_jobs.last_progress_at`。文字步驟短，heartbeat 主要防 S5 長 OR fallback。
4. 終態 **只**由 server 寫：`succeeded` 必須已有 `output_artifact_ids`（或明示 empty-success 契約）。**禁止** client 把 poll-max 當 server failed。

**Client（`pollExistingTask`）：**

| 條件 | 今日 | 改後 |
|------|------|------|
| `CHAT_TASK_POLL_MAX_MS` | UI `status: failed` | **soft-timeout UX**：顯示「仍在製作，可離開稍後回來」；**保持** `last_task_id`；**不要** persist `failed`。按鈕：繼續輪詢／回 Tasks |
| `getTask` throw | UI failed | 指數退避 3 次再顯示離線；session 仍 running |
| terminal `succeeded` 無 artifact | downloadPending | 再 poll 最多 3 次（R2 可見性）；仍無 → 明示 `ARTIFACT_PENDING`（ops），不是假成功慶祝 |
| remount | 讀 `last_task_id` | **維持**；Strict Mode kickoff set 已有 |

**Timeout 矩陣：**

| 層 | 預算 | 逾時行為 |
|----|------|----------|
| CF／OR／RW **單次**文字 | `LLM_PROVIDER_TIMEOUT_MS` **35s** | 下一 **同模型** binding |
| Lane B 整步 | `LLM_STEP_TIMEOUT_MS` **90s** | step failed；Capture 已發生的保留；HITL |
| Lane A local | `LOCAL_TOOL_TIMEOUT_MS` **30s** | `TOOL_TIMEOUT`；assembler 應遠低於此 |
| 薄媒體一步（legacy） | `MEDIA_STEP_TIMEOUT_MS` **10m** | 與 `RUNWARE_IMAGE_POLL` ~10m 對齊 |
| 整 task legacy | `TASK_WALL_TIMEOUT_MS` **12m** | **僅非 durable**。逾時＋provider 可能仍跑 → **不應 Release**（ADR-0013 GREEN 路徑；今日 legacy 仍 fail+release＝S1） |
| Client poll | 13m | **不再**當失敗；見上 |
| Durable media | 無短 deadline；stall＝`last_progress_at`；zombie → `needs_reconciliation` **hold** | 維持 ADR-0013；**擴大 allowlist 前**必須 per-stage 試點 |

**Poll vs webhook：**

| 路徑 | 機制 | 理由 |
|------|------|------|
| Workers AI 文字／toMarkdown | **同步** `env.AI.run`／`toMarkdown` | CF 無 job id；HK 亞秒～數秒；不要假 queue |
| Runware 圖／影 | 今日 `submitAndPoll*`；durable 試點＝`submitOnce`＋Workflow `sleep`＋`checkOnce` | 無可靠 webhook 前維持 poll。webhook 與 poll 競態：`generation.test.ts` 已規定 terminal 後忽略第二次 |
| Chat UX | HTTP poll 1.5s | CONTEXT：無 WebSocket |

**Fail-closed vs retry：**

| 錯誤 | retry？ | 用戶 |
|------|---------|------|
| CF 429／3040、5xx、35s timeout | **同模型**下一 binding；Queue **不要**為同一 task 再 execute 全文 | 全敗 → 明示失敗＋requote／換員工 |
| Region 403 | 同模型下一 binding；耗盡 → `WORKER_GEO_UNAVAILABLE` | NeedsRequotePanel（已有 role-forward） |
| 401／10000／`WORKERS_AI_BINDING_MISSING` | **不要** retry 五次 Queue | ops：補 token／binding；用戶見「暫時無法使用該員工」 |
| `POLL_TIMEOUT` legacy media | 今日 fail+release（壞） | 改 hold 或 Durable；HITL |
| 內容政策／INPUT_REQUIRED | ack、terminal failed | 改稿；不重送 |
| GenerationOrchestrator 缺 binding | Queue retry（ADR-0013 已有） | 不 terminal、不 orphan |

**TRUE results 定義：** Task `succeeded` ∧ 至少一個 consumer artifact（或 document-intelligence 的 report+ledger 雙檔）∧ magic-byte／MIME 通過（Launch Standard）∧ **沒有** mock 文字當 live ∧ Capture ≤ Quote ceiling。`creditRefresh` 在 succeeded 後 soft 拉 bootstrap（已有）。

**WORKER_GEO_UNAVAILABLE：** 保持 ADR-0015。純 `@cf/` hosted **不**因 HK 國籍被拒（probe GEO_BLOCK=0）。仍可能：Gemini 用戶 SKU、Partner klein 未來 403、容量 429（那是 capacity 不是 geo——**不要**誤標 geo）。

### 3.4 文字 Cloudflare-first 之後，仍要做的 stuck 修復（本檔範圍）

**P0（與 CF adapter 同 PR 或緊接）：**

1. Pipeline 改讀 bindings（否則 CF 形同沒加）——S6。
2. `executeText` 缺 `workers-ai`／缺 `env.AI` → 明示碼，**禁止** mock——S7。
3. Client poll-max **不要**寫 local failed——S3。
4. Token：Workers AI Edit（§6.1）——S11。

**P1（防 stuck，不完全是 CF）：**

5. Heartbeat／`provider.attempt` events。
6. `succeeded` 無 artifact 的短重試。
7. 將 idea／snow／illustrated **納入** ADR-0013 擴大計畫（**另任務**；本檔不改 `DURABLE_GENERATION_CREW_IDS`）。

**不要：** 為 glm 文字做 Workflow。不要為 CF 429 自動改打 Kimi。

---

## 4. 讀文件：PDF／DOCX／圖／XLS——完整 ingest 矩陣

> [pdf-and-qc.md](./pdf-and-qc.md) 覆蓋 **產出**（writer→assembler）與 QC；**讀入**矩陣以本節為準。

### 4.1 今日事實（勿發明）

| 元件 | 路徑 | 做什麼 |
|------|------|--------|
| Chat ingest | `worker/src/attachments/local-parse.ts` | 無網路；PDF／DOCX→`document-extract`；XLSX zip XML；PPTX slide text；image＝**只 meta**（`needs_vision_or_ocr`） |
| toMarkdown seam | `attachments/to-markdown-adapter.ts` | flag `ATTACHMENT_TO_MARKDOWN=on` **且** `env.AI`。MIME：pdf／docx／xlsx／xls／jpeg／png／webp。**PPTX 明確不支援** |
| ingest 何時 enrich | `attachments/ingest.ts` L150–168 | 僅當 local status `partial` 或 `ready`；失敗加 `tomarkdown_adapter_error`，不升級 scanned-empty 為 ready（`mergeToMarkdownEnrichment`） |
| 官方 Document Intelligence | `document-intelligence-pipeline.ts` | **Always local — no paid provider**。掃描 PDF honesty：unsupported until OCR runtime_ready |
| `document_ocr.junior.kimi-k2.6` | catalog | `executable: false`／`status: draft`／`runtime_ready` 未開。OR Kimi p1 ＋ RW p2。**不是**官方步驟 |
| Official crew step | `text_normalizer.utility.local` | remap 自 `document_ocr.standard` |
| MIME allow | `assets/mime-allowlist.ts` | chat：jpeg／png／webp／md／txt／pdf／docx／xlsx／pptx。**無 `.xls` BIFF**、無 gif／bmp（即使 CF toMarkdown 後來支援） |
| wrangler | | `ATTACHMENT_TO_MARKDOWN=off`；**無** AI binding |
| Moondream | repo | **無** worker／catalog |
| `@cf/meta/llama-3.2-11b-vision-instruct` | 僅 `worker-configuration.d.ts` 型別 | **未** catalog、**未** HK probe |
| Runware OCR | | **無**獨立 OCR SKU；Kimi vision 可當用戶 OCR worker |

Cloudflare **沒有**獨立「OCR 產品」SKU。`env.AI.toMarkdown` 是 **Markdown conversion**：

- **PDF：** metadata ＋ 逐頁；有 `StructTree`（PDF/UA）則語意 MD，否則 **as-is 抽字**——**不是**點陣 OCR。來源：<https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/> （retrieved_at 2026-08-14）
- **Images：** 縮放 → `@cf/facebook/detr-resnet-50` 物件偵測 → **`@cf/google/gemma-4-26b-a4b-it` 描述**（caption）。GIF 只第一幀。這是 **看圖說話**，**不是**逐字轉錄掃描件。
- **定價：** 多數格式轉換免費；圖可能吃 Workers AI 額度。來源：同頁 Pricing。
- **支援列表：** `env.AI.toMarkdown().supported()` 或 REST `/ai/tomarkdown/supported`（changelog 2025-10-23）。程式已假設 xlsx；PPTX **不在**官方支援（adapter 註解）。

先前 OvisOCR2 研究（`plan/enhncement/bounded-assistant-evolution/research-ovisocr2-attachment-understanding-2026-08-10.md`）：**現在不要**為 OCR 單開 VPS；Hybrid＝local → toMarkdown → vision escalate。本方案 **對齊**，並把「vision」收斂到 **已 probe 的 hosted**（Gemma-4／Scout），官方 **不要**預設 Kimi。

### 4.2 裁決（per file type）

**要不要 Cloudflare OCR？**  
**不要當獨立產品。** 沒有 CF OCR API。掃描件走 **vision 轉錄 worker**（官方：Gemma-4；用戶可選 Kimi OCR SKU）。

**要不要 Workers AI `toMarkdown`？**  
**要，當 ingest enrich（flag），不是取代 local parser，也不是官方 document-intelligence 的新步驟。** 開 flag 的前提＝`wrangler` `ai` binding ＋ token 有 Workers AI（與推論同一缺口）。

**要不要保留 local parsers？**  
**要，永遠是 born-digital 的 SSOT。** toMarkdown 失敗必須留下 local 結果＋limitation。

**Vision LLM 給掃描？**  
**要，但只在 local 標 `needs_ocr`／image-only 之後。** 官方預設 **不是** `document_ocr.junior.kimi-k2.6`（貴、draft、Paid-plan）。新建（或先內部）`document_ocr.junior.gemma-4-26b-a4b-it`（`@cf/` p1）。HK Gemma-4 **文字** USABLE 3.7s；**帶圖尚未 probe**（open gap，owner＝Worker／QA）。

**Spreadsheet＝parse not OCR。** 禁止把 xlsx 當圖做 vision／toMarkdown-caption 當「表格真相」。

| 類型 | 偵測 | Primary | Enrich | Escalate（需用戶／官方契約） | 不要做 |
|------|------|---------|--------|------------------------------|--------|
| **PDF born-digital**（有文字層／StructTree） | `document-extract`：有 paragraphs；無 `possible_scanned_or_image_only_pdf` | **local** `extractDocument` | 可選 toMarkdown 補結構 | 不需要 | 不為了「更聰明」改打 LLM 發明段落 |
| **PDF scanned／image-only** | limitations 含 `possible_scanned_or_image_only_pdf`／`needs_ocr`；status `partial` | local 誠實 partial | toMarkdown **可能仍空**（無文字層） | **頁轉圖 → Gemma-4 vision 轉錄**（平台成本若在 Assistant ingest；Task OCR 則 Quote 該 worker）。官方 `document-intelligence` **可維持拒絕掃描**直到 OCR worker `runtime_ready` | 不把 caption 當 OCR；不靜默當 ready |
| **DOCX born-digital** | OOXML | **local** | 可選 toMarkdown | 少見；宏／external rel → 保持 `partial` | 不 OCR 整份 DOCX |
| **DOCX 內嵌掃描圖為主** | 文字很少＋images | local partial | toMarkdown 幫不上圖 | 抽出圖 → 同掃描 escalate | 假裝已讀 |
| **JPEG／PNG／WebP** | image MIME | 今日 meta-only | toMarkdown＝**Gemma-4 描述**（可當 Planner hint，limitation 保留 `image_content_not_understood` 直到確認） | 若用戶要「逐字抄」→ OCR worker（Gemma-4 轉錄 prompt，不是 caption） | 不把描述當 OCR 真文；不預設 Kimi |
| **GIF／BMP** | 不在 chat allowlist | 不收 | — | — | 不要只因 CF 支援就開放，除非產品要 |
| **XLSX** | zip `xl/` | **local `extractXlsx`**（sharedStrings＋前 8 張×80 列） | toMarkdown **可**當第二視角，**衝突以 local 儲存格為準** | 不 escalate vision | **禁止 OCR**；不把 caption 當數字 |
| **XLS (BIFF)** | 不在 allowlist | **unsupported** | — | 請另存 xlsx | 不要 toMarkdown 碰未知 binary |
| **PPTX** | slide XML | **local**（誠實 `partial`：無 layout／notes／charts） | **不呼叫** toMarkdown（CF 不支援） | 能力缺口 Grill；非 OCR | 不要送 CF |
| **text／md** | UTF-8 | **local** | 不需要 | — | — |
| **官方 document-intelligence 產出** | 用戶上傳 DOCX／PDF | **維持** `document-intelligence-pipeline.ts` local | 可選在 **ingest 前** enrich 同一 bytes，pipeline 仍 local-first；掃描仍 honesty 拒絕直到 OCR ready | 啟用 OCR worker 後可加 **第二步**（新 Quote／新 Launch Standard），**不是**靜默塞進現有一步 | 不改成 LLM 寫報告 |

Assistant 附件 enrich＝**平台成本**（CONTEXT），不進用戶 Quote。用戶主動跑 OCR Worker／官方加 OCR 步＝正常 Quote。

### 4.3 OCR worker 產品化（官方仍可不引用）

1. **不要**把 draft Kimi OCR 標 `executable:true` 當官方預設。
2. 新 `document_ocr.junior.gemma-4-26b-a4b-it`：`workers-ai` p1；prompt＝忠實轉錄、不確定字形標記、不發明。HK 帶圖 probe PASS 才 `runtime_ready`。
3. 用戶可選 `document_ocr.junior.kimi-k2.6`（貴）；可加 `@cf/moonshotai/kimi-k2.6` p1（Paid-plan；rate 跟 max×2）。
4. `official.document-intelligence` 加 OCR 步＝**換契約**（ADR-0011／0012），等於新樣本；在此之前保持 born-digital only。

### 4.4 QC（產出側，摘要）

細節仍見 [pdf-and-qc.md](./pdf-and-qc.md) §3–4。本方案不改：QI 獨立 worker；官方 QI → glm-4.7-flash；可選 Guard `@cf/meta/llama-guard-3-8b`（HK 420 ms USABLE；Llama 授權法務）；**僅 FAIL** 才 `quality_inspector.mid.gpt-oss-20b`；禁止自動 Kimi；禁止 QI 整篇重寫。Quote ceiling 含最壞一次 escalate。

---

## 5. 如何接進現有 worker module

**不重寫** ProviderRegistry 形狀；**additive**。

```
Worker（角色）
  └── logical_model_id（一 worker 一模型）
        └── bindings[] priority 升序
              ├── workers-ai   @cf/author/model     ← 官方文字 p1
              ├── openrouter
              └── runware
```

### 5.1 必改檔（實作清單）

| 檔 | 改什麼 |
|----|--------|
| `plan/worker-catalog.schema.md` | `providers[]` 含 `workers-ai`；`provider_model_id` 形如 `@cf/...` |
| `plan/worker-catalog.json` | 頂層 providers；新 logical models／workers／rate cards；官方 `steps[].worker_id`；**intern 不動** |
| `worker/src/providers/text/types.ts` | `TextProviderName` += `'workers-ai'` |
| **新** `worker/src/providers/text/workers-ai.ts` | `env.AI.run`；usage tokens → `ProviderUsage`；分類 429／3040／401／5035 |
| `worker/src/providers/registry.ts` | `executeText` 分支；缺 binding → `WORKERS_AI_BINDING_MISSING`；**live `allowMockTextFallback: false`** |
| `worker/src/execute/resolve.ts` | `pickPreferredBinding`：**只** `priority`（再 cost）。刪「OR 特權」 |
| `worker/src/execute/dispatch.ts` | candidates＝**全部** bindings 依 priority；`crossProviderFallbackBindings` 含 `workers-ai`；不再要求先有 OR 才 fallback |
| `worker/src/execute/execute.test.ts` | 翻轉「prefer openrouter」；CF p1→OR p2；region-403 仍不跨模型 |
| `worker/src/providers/*-pipeline.ts` | 文字段改 `allowed_bindings` |
| `worker/src/planner/types.ts` + `openrouter-planner.ts` | 新 planner worker（Phase 3） |
| `worker/src/planner/deterministic-draft.ts` | `preferOfficialDefault` rank（§1.2） |
| `wrangler.jsonc` | `ai: { binding: "AI" }`（dev＋production）；**不寫 secrets** |
| `worker/src/env.ts` | `AI` 從「僅 toMarkdown」擴成 inference＋toMarkdown |
| `CONTEXT.md` | 「PDF writer → OpenRouter」改「官方文字 → workers-ai hosted」——**實作合併時**再改 |
| `apps/web/.../ChatScreen.tsx` | poll-max 不當 server failed（§3.3） |

Flag：`WORKERS_AI_INFERENCE=off\|shadow\|enforce`（比照 `GEO_ROUTING_MODE`）。Unset＝`off`。Shadow：打 CF 記 latency，生產仍舊 primary。Enforce：catalog priority 生效。

ADR-0008 **不必新 ADR**（已寫「未來可加 provider」）。官方預設從 OR 改 CF：ADR-0008 短補充或 CONTEXT 修訂即可。

### 5.2 對齊 changeworker.md 的缺口（本檔補齊）

| 缺口 | changeworker | 本檔補 |
|------|--------------|--------|
| `.env` token 無 Workers AI Edit | 未列為整合 P0 | **§6.1** 必做；否則 401／10000 |
| Deprecated Gemma 3／7b | mapping 勿新綁 | HK：**5018 DENIED**／**7000 無路由**；intern `gemma-4-*-free` 是 **OR :free**，≠ 付費 `@cf/google/gemma-4-26b-a4b-it` |
| `flux-2-klein-4b` | 非官方 default | HK：**multipart 400／5006，未探**；不是 partner geo-403。官方不用 |
| intern vs 付費 `@cf` | 禁止 intern 綁 CF paid | intern id 例：`clerk.intern.gpt-oss-20b-free` 等；`@cf/openai/gpt-oss-20b` 是 **$0.20/$0.30** → junior／escalate，**不是** 0 Credits |
| assembler local | 不變 | 重申；Lane A 不碰 `env.AI` |
| `pickPreferredBinding` OR 特權 | 有寫 | **加上** `runLaneB` 只組 OR candidates 的致命洞（§2.2） |
| 卡住／真結果 | 幾乎沒寫 | **§3 全文** |
| 讀 xls／掃描／圖 | pdf-and-qc 只產出 | **§4 全文** |
| Gemma-4 帶圖 | geo §7 未做 | 仍 open；vision／OCR 不得 `runtime_ready` 直到 probe |
| TW／SG／US egress | 未做 | 仍 open；HK 已過不能外推「全球無 429」 |
| Dual binding 漲價 | Kimi CF＞OR | 接受 max×2 或拆兩名員工；**建議同一 logical 接受漲價**（mapping §2.3） |

---

## 6. 整合缺口與開放項（含 owner）

### 6.1 P0 憑證／binding（Ops）

| 項 | Owner | 說明 |
|----|-------|------|
| API token **Account → Workers AI → Edit** | Ops | 現有部署 token **不要**拿去硬試 `/ai/run`。Dashboard 另建；或 `npx wrangler login` 僅限本機探測。**禁止**把 token 寫進 repo |
| `wrangler.jsonc` `ai` binding | Worker | 無 binding 則 `env.AI` undefined → 所有 `@cf/` 與 toMarkdown 失敗 |
| 生產 enforce 前 checklist | Owner／QA | binding 存在；token 權限；`WORKERS_AI_INFERENCE=shadow` 先看 latency |

### 6.2 仍未探測（Worker／QA）

| 項 | 為何擋 |
|----|--------|
| TW／SG／US／`unknown` egress | HK≠全球容量 |
| Gemma-4 **帶圖** | 官方 vision／OCR／toMarkdown 圖管線依賴它 |
| `flux-2-klein` multipart 便宜跑 | 僅當要對照 partner 403；官方仍不用 |
| Free-plan 帳對 Kimi／glm-5.2 是否 5035 | 本帳已付費，無法在此重現 |
| Llama／Gemma／BFL **商用條款** | Legal；不過則 Scout／Guard／schnell 下架官方 |

### 6.3 產品／Catalog（Admin＋Crew lifecycle）

| 項 | Owner |
|----|-------|
| 新 worker_id ＋ rate cards（**不要**重用 `text.mid` Gemini 卡） | Catalog |
| 官方 12 crew 改 `steps[].worker_id` ＋新 sample SHA＋`crew:lifecycle-check` | Crew lifecycle |
| Planner 換 glm 後 Grill JSON unpaid eval | Assistant eval |
| Kimi dual-bind 漲價文案 | Product |
| OCR worker `runtime_ready` 門檻（帶圖 probe＋zh-TW 掃描 fixture） | QA |
| `.xls` 是否支援 | Product：預設否，請另存 xlsx |

### 6.4 前端 stuck UX

| 項 | Owner |
|----|-------|
| poll-max 不當 failed | Web |
| ARTIFACT_PENDING 短重試 | Web＋Worker |
| 長媒體仍 12m wall | 不在本 CF 文字範圍；跟 ADR-0013 擴大（Generation） |

---

## 7. 分期（實作時）

沿用 changeworker 分期，**插入**本檔補的 P0：

| Phase | 內容 | 完成定義 |
|-------|------|----------|
| **0** 契約 | schema `workers-ai`；`TextProviderName`；mock `env.AI.run`；wrangler **dev** `ai` binding；**Ops 建 AI token** | unit 綠；無生產流量 |
| **1** Adapter＋選模 | `workers-ai.ts`；`pickPreferredBinding`；**candidates＝全 bindings**；registry 禁 mock；CF 429 分類 | `execute.test.ts`：CF p1 先打；OR 特權測試刪除 |
| **1b** Wait UX | client poll-max；ARTIFACT_PENDING | Chat 假失敗消失 |
| **2** Catalog seed | 新 glm workers／QI／researcher／planner；intern 不動；bump `catalog_version` | Admin publish |
| **3** Pipeline 去硬編碼＋官方 `worker_id`＋Launch Standard | 12 crew 該改的都改 | 不再先打 RW DeepSeek／Gemini |
| **3b** Planner glm worker | unpaid eval | Grill 不漏模型名 |
| **4** 可選 flux-schnell preview SKU | 官方插圖 **不**自動改指 | HITL 後才 Seedream |
| **5** QC Guard＋FAIL escalate | Quote 含 escalate | schema 仍 `assertChecklistShape` |
| **6** Ingest | `ATTACHMENT_TO_MARKDOWN` staging 驗 jpeg／png／webp／掃描 PDF／xlsx；PPTX 不送 CF | honesty：掃描未 OCR 不得 ready |
| **7** OCR worker（Gemma-4） | 帶圖 probe 後才 ready | document-intelligence 契約另案 |

`enforce` 需 Owner／QA：HK／TW latency、官方 12 mock E2E、至少 proposal＋qa-brief＋idea brief live sample。

---

## 8. 驗收（enforce 前）

1. 官方文字：catalog **與** live pipeline 都先打 `@cf/zai-org/glm-4.7-flash`，不再先打 Gemini 或硬編碼 DeepSeek。  
2. 用戶 Edit Crew 仍可選 Kimi／Gemini（geo 允許時）。  
3. intern 仍 0 Credits，無付費 CF binding。  
4. 影片 I2V 與 Seedream 仍 Runware。  
5. Assembler 仍 local、測試中不碰 `env.AI`。  
6. Region／容量：同模型 fallback 或明示 `WORKER_GEO_UNAVAILABLE`／`PROVIDER_EXECUTE_FAILED`；無 silent paid recovery、無跨模。  
7. 缺 `env.AI` 或 token 401 → 明示，無 mock 真結果。  
8. Chat 13m 不再把仍 running 的 task 標成 local failed。  
9. xlsx 走 local parse；掃描 PDF 在 OCR ready 前保持 partial／unsupported（document-intelligence honesty）。  
10. 改綁的 official crew 通過 Launch Standard（新 sample SHA）。

---

## 9. 引用

- HK probe：本目錄 `hk-model-probe.md`（2026-08-14）  
- Workers AI 模型／定價：<https://developers.cloudflare.com/workers-ai/models/> 、<https://developers.cloudflare.com/workers-ai/platform/pricing/>  
- Errors 429／3040／5035：<https://developers.cloudflare.com/workers-ai/platform/errors/> 、<https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/>  
- toMarkdown：<https://developers.cloudflare.com/workers-ai/features/markdown-conversion/> 、how-it-works、supported endpoint changelog 2025-10-23、GIF／BMP 2026-07-08  
- DLS：<https://developers.cloudflare.com/data-localization/compatibility/>  
- Workflows：<https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/>  
- ADR-0008、0011、0012、0013、0015；`CONTEXT.md`；`plan/worker-catalog.json` `2026-08-03-markets-ui-v12`
