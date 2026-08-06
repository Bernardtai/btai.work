# Long-running generation resilience plan

- **Date:** 2026-08-02
- **Scope:** Worker / provider polling / Queue / Task state / timeout / reservation
- **Mode:** Investigation + plan（2026-08-02）；**implementation landed** in `worker/src/generation/` + ADR-0013（見 runbook；未 deploy）
- **Avoid conflict:** 不修改 `worker/src/crew-lifecycle/`、不改共用 ADR／CONTEXT；與 ADR-0012 lifecycle 正交（本計畫管 **execution durability**，lifecycle 管 official Crew publish／eval）
- **Docs queried:** 2026-08-02（Cloudflare Docs MCP + Runware primary docs）

---

## Executive verdict

**現況無法可靠區分「慢」與「真死」。** 影像／影片生成以 **同一次 Queue consumer invocation 內長輪詢** 完成；硬 timeout（task wall **12m**、media step **10m**、video poll **~15m**）與 Cloudflare **Queue consumer wall 15m** 疊加。超時會把 Task 標 `failed` 並 **立即 release reservation**，即使 provider 可能仍在跑／仍可能扣款，且 **未持久化可 resume 的 provider job cursor**（除部分 pipeline 用 `uuidFromSeed` 可重提以外）。

**建議架構（本 repo）：Cloudflare Workflows 為 media orchestration 主幹**，D1 為 progress／lease SSOT，Queues 只做短 dispatch／reconciler，Runware webhook + poll reconciliation。  
**是否立即擋 production：** **不建議全面封鎖**（多數雪景／短媒體若落在 <10–12m 仍可成功）；但 **應視為 Critical risk**：任何可能 >12m 的 generation、或 production Queue 負載導致接近 15m wall，會出現 **假失敗 + 錯帳 + 不可 resume**。上線更長模型／更高併發前必須落地本計畫 Phase 1–2。

---

## 1. Cloudflare / provider primary sources（2026-08-02）

| Topic | URL | Relevant fact |
|-------|-----|----------------|
| Workers duration / waitUntil | https://developers.cloudflare.com/workers/platform/limits/ | HTTP unlimited wall while client connected; **Queue consumer / Cron / DO alarm = 15 min wall**; `waitUntil` **≤30s after response/disconnect** |
| CPU time | https://developers.cloudflare.com/workers/platform/limits/ + https://developers.cloudflare.com/changelog/post/2025-03-25-higher-cpu-limits/ | Default 30s CPU; opt-in `limits.cpu_ms` up to **300_000 (5 min)**; waiting on I/O **not** CPU |
| Queues consumer config | https://developers.cloudflare.com/workers/wrangler/configuration/ | `max_retries`, `dead_letter_queue`, `retry_delay`, batch, concurrency |
| Queues ack / retry delay | https://developers.cloudflare.com/queues/configuration/javascript-apis/ | `message.retry({ delaySeconds })`; send `delaySeconds` **0–86400** |
| Queues retention | https://developers.cloudflare.com/changelog/post/2025-02-14-customize-queue-retention-period/ | Retention **60s–14 days** (default historically 4d) |
| Workflows limits | https://developers.cloudflare.com/workflows/reference/limits/ | Per-step wall **unlimited**; `step.sleep` ≤ **365 days**; waiting instances **don’t** count concurrency; instance can run forever within step/CPU/step-count limits |
| Workflows sleep / retry / waitForEvent | https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/ + https://developers.cloudflare.com/workflows/build/workers-api/ | `step.sleep` / `sleepUntil`; step retries; `waitForEvent` default timeout **24h** |
| DO alarms | https://developers.cloudflare.com/durable-objects/api/alarms/ + best-practices | Per-entity schedule; **alarm handler wall 15m**; must re-arm |
| waitUntil context | https://developers.cloudflare.com/workers/runtime-apis/context/ | Post-response work capped **30s**; long work → Queues |
| Observability / best practices | https://developers.cloudflare.com/workers/observability/ + https://developers.cloudflare.com/workers/best-practices/workers-best-practices/ | Logs/traces; **no floating promises / no global mutable request state**; Queues+Workflows for background |
| Runware polling | https://runware.ai/docs/platform/task-polling | `deliveryMethod: async` → `getResponse`; status `processing\|success\|error`; optional `progress` 0–100; **exponential backoff** recommended |
| Runware webhooks | https://runware.ai/docs/platform/webhooks | POST on complete; **2xx ≤~5s**; retry with exp backoff + jitter |

---

## 2. Current architecture snapshot

```
createTask → Reserve (D1) → Queue send
                ↓
   queue consumer (≤15m wall) OR inline waitUntil (≤30s post-HTTP!)
                ↓
   executeTask() ── withTimeout(TASK_WALL=12m)
                ↓
   pipeline / executeCatalogWorker ── withTimeout(MEDIA=10m | LLM=90s | LOCAL=30s)
                ↓
   Runware submitAndPoll* ── pollAsyncTask(fixed interval × maxAttempts)
                ↓
   success → Capture ≤ ceiling | failure/timeout → Release
```

**Bindings（`wrangler.jsonc`）：** D1 `DB`, KV, R2 `ASSETS`, Queue `TASK_QUEUE` producer+consumer；`observability.enabled: true`；`compatibility_date: 2026-07-01` + `nodejs_compat`；production `TASK_QUEUE_MODE=cloudflare`。  
**缺：** `max_retries` / `dead_letter_queue` / `retry_delay`、`limits.cpu_ms`、Workflows binding、service bindings、Runware webhook route。

---

## 3. Findings（Critical / Required / Optional）

### Critical

| ID | Finding | Evidence |
|----|---------|----------|
| C1 | **單次 Queue invocation 內長輪詢**；接近／超過 **15m consumer wall** 會被 runtime 砍掉 | `worker/src/queue/consumer.ts` 23–42；CF limits Queue consumer 15m |
| C2 | **Task wall 12m** 包住整段 execute；超時 → `failed` + **releaseCredits** | `worker/src/execute/timeouts.ts` 7；`worker/src/tasks/service.ts` 1063–1138 |
| C3 | **Video poll budget ~15m**（10s×90）與 **MEDIA_STEP 10m**／**TASK_WALL 12m** 不一致 → 影片常先被 step/task timer 殺掉 | `runware.ts` 13–14；`timeouts.ts` 7–16；`dispatch.ts` 370–414 |
| C4 | **Timeout ≠ provider dead**：`withTimeout` **不 abort** 底層 poll；race 輸家可繼續跑；帳卻已 release | `timeouts.ts` 32–54；`service.ts` 1136–1138 |
| C5 | **無 durable provider cursor／lease**：DB 無 `provider_job_id` / `last_progress_at` / `next_check_at`；重啟無法 resume polling | migrations `0001`/`0003`；poll 僅記憶體內 loop `runware.ts` 332–363 |
| C6 | **Queue 無 DLQ / max_retries / retry_delay**；失敗 retry 後可能 **丟棄** | `wrangler.jsonc` 26–32、78–83 |
| C7 | Timeout／POLL_TIMEOUT 路徑 **立即 release**，若 provider 仍 processing／已收費 → **錯帳風險** | `service.ts` 1136–1138 + Runware async semantics |

### Required

| ID | Finding | Evidence |
|----|---------|----------|
| R1 | Consumer idempotency 用 **module `Set`**（跨 isolate 無效） | `consumer.ts` 13–27 |
| R2 | `executeTask` **無 CAS**：不檢查 terminal／lease，retry 可重跑已 `running`/`failed` | `service.ts` 1054–1058 |
| R3 | Official pipelines 多用 `uuidFromSeed(taskId:stage)`（可近似 exactly-once submit）；**thin dispatch** 用 `crypto.randomUUID()` → retry **重複 submit** | e.g. `snow-pipeline.ts` 202–250 vs `dispatch.ts` 584 |
| R4 | Inline 依賴 `waitUntil`（**30s**）；長任務在 local／誤配 inline 會被砍 | `publish.ts` 7–23；`inline.ts` 28–30；CF waitUntil docs |
| R5 | Progress 事件（`onProgress`）未寫成可查詢的 liveness 欄位；stall 無法觀測 | snow pipeline progress callbacks vs DB schema |
| R6 | 無 Runware **webhook** 接收／reconcile；僅 poll | repo 僅 Stripe webhook |
| R7 | Ledger capture/release **idempotent by reference**（好）；但 **無 orphan reservation reconciler** | `ledger.ts` / `ledger/service.ts`；無 cron/reconcile job |

### Optional

| ID | Finding | Evidence |
|----|---------|----------|
| O1 | `observability.enabled` 已開；缺 structured generation metrics／alerts／runbook | `wrangler.jsonc` 8–10 |
| O2 | 無 `limits.cpu_ms`（預設 30s CPU 通常夠 I/O-bound poll，但 mux／大 buffer 需留意） | wrangler 無 `limits` |
| O3 | Video processor Container／DO 註解未在 default wrangler 啟用 | `wrangler.jsonc` 54–59 |
| O4 | compatibility_date 2026-07-01 合理；可跟進最新 best-practice date | wrangler + CF best practices |

---

## 4. Timeout inventory（真實作用範圍）

| Constant / mechanism | Value | Scope class | Files |
|----------------------|-------|-------------|-------|
| `RUNWARE_IMAGE_POLL` | 5s × 120 ≈ **10m** | **Provider generation deadline**（硬砍 poll） | `runware.ts` 13 |
| `RUNWARE_VIDEO_POLL` | 10s × 90 ≈ **15m** | **Provider generation deadline** | `runware.ts` 14 |
| `MEDIA_STEP_TIMEOUT_MS` | **10m** | **Step wall**（race；不 cancel provider） | `timeouts.ts` 16；`dispatch.ts` |
| `TASK_WALL_TIMEOUT_MS` | **12m** | **Task wall**（race；fail+release） | `timeouts.ts` 7；`service.ts` 1063–1130 |
| `LLM_STEP_TIMEOUT_MS` | 90s | Step wall（text） | `timeouts.ts` 10 |
| `LOCAL_TOOL_TIMEOUT_MS` | 30s | Step wall（skills） | `timeouts.ts` 19 |
| Planner `setTimeout` abort | varies | **Single HTTP attempt** | `planner/router.ts` 92+ |
| Quote / replan / upload TTL | 15m | **Business TTL**（非 generation） | quotes/assets/tasks |
| CF Queue consumer wall | **15m** | **Platform hard wall** | CF docs |
| CF `waitUntil` | **30s** post-end | Inline / post-response | CF docs |
| CF Queue `delaySeconds` | ≤24h | Retry／deferred delivery | CF docs |
| Runware `getResponse` HTTP | no app AbortSignal on poll loop | **Single attempt** unbounded unless fetch default | `runware.ts` 291–303, 332–350 |

**現況沒有：** stall threshold、lease TTL、absolute safety horizon（zombie）、HTTP attempt timeout on status poll、progress-based continue。

---

## 5. What happens at 15–60 minutes today

| Elapsed | Worker invocation | Queue message | Task DB | Reservation | Provider job | Resume? |
|---------|-------------------|---------------|---------|-------------|--------------|---------|
| 0–10m | Consumer 仍跑；poll loop | 未 ack | `running` | `reserved` | processing（記憶體 poll） | N/A |
| ~10m | Thin media `STEP_TIMEOUT` 或 image poll `POLL_TIMEOUT` | 若 throw → retry；executeTask catch 後 **rethrow** → `message.retry()` | `failed` | **released** | 可能仍 processing | **否**（cursor 未存；且已 failed） |
| ~12m | `TASK_TIMEOUT` | 同上 | `failed` + release | released | 可能仍跑 | 否 |
| ~15m | **Queue wall kill** 或 video poll timeout | 未乾淨 ack → redelivery | 可能卡 `running` 或已 `failed` | 可能 orphan `reserved` 或已 released | 可能仍跑 | **不可靠** |
| 20–60m slow success | 已失敗／已 release／或 stuck running | DLQ 未設 → 丟或重試 storm | 與 provider 脫節 | 錯帳／鎖額 | 完成但無人採收 | **無 late completion harvester** |

Duplicate consumer：`handledMessages` 無效跨 isolate；`executeTask` 無 terminal guard → **重複執行**。Official `uuidFromSeed` 可降低重複扣 provider 風險；thin path `randomUUID` 會 **雙提交**。

---

## 6. Architecture comparison → recommendation

| Option | Pros | Cons | Fit |
|--------|------|------|-----|
| **A. Workflows**（submit step → sleep → status step → …；可選 waitForEvent） | 官方長任務模型；waiting 不佔 concurrency；sleep 可極長；step retry；webhook 事件；每 step wall unlimited | 新 binding／程式模型；需遷移 execute 路徑 | **Recommended** |
| **B. Queues delayed retry**（ack + re-send／retry with delay；每 tick 短 status check） | 已有 Queue；改動面較小 | 15m wall 仍約束單 tick；「仍 processing」易耗盡 `max_retries`；狀態機要自建；無原生 waitForEvent | **過渡／輔助**（reconciler、dispatch） |
| **C. DO alarm per task** | 精確 per-entity 排程；強一致本地 storage | Alarm **15m wall**；自管 re-arm／fencing；與現有 Task/D1 雙寫 | **備援**（極熱路徑或 webhook coalescing），非主幹 |

### Recommended architecture（本 repo）

```
HTTP createTask
  → D1: task=queued, reservation=reserved, attempt_id, idempotency_key
  → Queue: short "start_generation" (ack in seconds)
       → start Workflow instance id = task_id (or task_id:attempt)

Workflow GenerationOrchestrator
  step.do submit_provider        # persist provider_job_id, state=submitted
  loop:
    step.do poll_or_reconcile    # short HTTP attempt timeout + bounded retry
      if processing + progress → update last_progress_at, renew lease
      if success → artifact_ready
      if provider error → failed
      if no progress > stall_threshold + evidence → stalled (hold reservation)
      if network unknown → degraded, schedule recheck (do NOT fail/release)
    step.sleep(backoff_with_jitter)   # OR waitForEvent(webhook) with timeout then poll
  step.do validate_artifact
  step.do capture_or_release      # capture≤ceiling; release only terminal fail/cancel
```

- **D1 = SSOT** for Task + generation progress fields（見 §7）。
- **Workflows = orchestrator**（不要單 request 長輪詢）。
- **Queues =** enqueue workflow + **reconciler**（orphan reservation／stuck lease／DLQ）。
- **Webhook** = fast path；**poll** = source of truth reconcile（防丟 webhook／亂序）。
- **ADR-0012 lifecycle** 維持 publish／preflight／eval；本 orchestrator 只掛在 **execute／capture** seam，不複製 Crew definition。

---

## 7. Progress-based liveness state machine

### States

`queued` → `submitted` → `provider_processing` → `artifact_ready` → `validating` → `succeeded`  
分支：`stalled`｜`failed`｜`cancelled`  
輔助：`degraded_recheck`（網路／未知；非終態）

### Terminal

`succeeded`｜`failed`｜`cancelled` — **不可逆**（CAS update `WHERE status NOT IN (...)`）。

### Persisted fields（建議新表 `task_generation_runs` 或擴充 `task_steps`；**additive only**）

| Field | Purpose |
|-------|---------|
| `provider_job_id` | Runware `taskUUID` |
| `last_provider_state` | processing/success/error/unknown |
| `last_progress_at` | 進度或狀態變更時間 |
| `last_progress_value` | optional 0–100 |
| `next_check_at` | 下次 poll／workflow wake |
| `lease_owner` / `lease_expires_at` / `lease_token` | fencing |
| `poll_count` | 觀測 |
| `attempt_id` | 與 Quote／Task attempt 對齊 |
| `idempotency_key` | submit exactly-once |
| `workflow_instance_id` | CF Workflow id |
| `stall_reason` / `safety_horizon_at` | ops |

### Transition rules（摘要）

1. **queued→submitted**：CAS claim lease；submit with deterministic `taskUUID`；persist id **before** ack。
2. **submitted→provider_processing**：getResponse=`processing` 或 webhook pending。
3. **provider_processing 續住**：有 progress／state 變化 → bump `last_progress_at`、renew lease、backoff sleep。
4. **→artifact_ready**：success + URL／bytes ref（R2 key）。
5. **→validating→succeeded**：semantic／magic／mux；**capture ≤ ceiling**。
6. **→stalled**：`now - last_progress_at > stall_threshold` **且** provider 仍 processing／unknown **且** 未過 safety horizon；**不 release**；告警人工。
7. **→failed**：provider `error`／明確取消／過 safety horizon 經 review policy；再 **release**。
8. **degraded_recheck**：5xx／網路；延長 lease；較短 recheck；**禁止**當 fail。
9. **Late completion**：webhook／reconciler 見 success 而 Task 為 stalled／failed-with-hold → **harvest**（若未 release）或 **ops credit adjust**（若已錯誤 release）— 以 ledger idempotency + artifact CAS 防 double charge。

---

## 8. Timeout / lease / backoff / recovery policy

| Layer | Policy | Default proposal（evidence-based；可 config override） |
|-------|--------|------------------------------------------------------|
| Status HTTP attempt | 短 timeout + bounded retry | **10s** attempt；最多 **3** 次；僅 transient |
| Poll cadence | 指數／分段 + jitter | Start **2s**（image）／**5–10s**（video initial delay per Runware docs）；cap **60–120s**；±20% jitter |
| Lease TTL | 略 > 2× next backoff | e.g. `max(120s, 2.5 × next_delay)`；每次成功 poll renew |
| Stall threshold | **無進度** + provider evidence | Image：**15m** no progress；Video：**20m** no progress（相對現有 10–15m 硬砍放寬，改看 progress） |
| Absolute safety horizon | 防 zombie；人工可 override | Image：**60m**；Video：**4h**（遠高於現有 poll；對齊「長尾仍可能成功」；需 config／SLA 文件覆寫，非 magick） |
| Network unknown | degraded | 不 fail／不 release；alert on sustained |
| Provider explicit error | fail | release ok |
| User cancel | cancelled | release；best-effort provider cancel if API 存在 |
| Webhook | waitForEvent timeout 後 fallback poll | timeout 建議 **stall_threshold** 級；仍 reconcile |
| Capture | success only | `clampCatalogCaptureCredits` ≤ reserved |
| Stalled billing | **hold reservation** | reconciler 掃描；人工或 policy 後 release／capture |

---

## 9. Billing correctness

1. **Reserve**：createTask 時一次 ceiling（現有）；lease 延長 **不** 新增 reserve（避免雙持有）。
2. **Capture**：僅 `succeeded`；≤ `task_reservations.reserved_credits`；ledger 已 idempotent by `(task, capture)`。
3. **Release**：僅明確 `failed`／`cancelled`／safety-horizon **confirmed dead**；**禁止**在 `stalled`／`degraded`／timeout-without-provider-error。
4. **遷移期**：現有 `TASK_TIMEOUT`→release 行為必須 feature-flag 關閉或改為 `stalled`。
5. **Reconciler**（Queue／Cron）：  
   - `reserved` 且 Task terminal 不一致  
   - lease expired 且無 workflow  
   - provider success 但未 capture  
   - late artifact in R2／getResponse success

---

## 10. Idempotency / concurrency

| Risk | Mitigation |
|------|------------|
| At-least-once Queue | Workflow start idempotent by `task_id`；D1 CAS |
| Duplicate poll | lease_token fencing；stale writer ignore |
| Submit exactly-once | 一律 `uuidFromSeed(taskId:step:attempt)`（含 thin path） |
| Terminal irreversible | SQL CHECK + CAS |
| Out-of-order webhook | ignore if terminal；if success+nonterminal → harvest with singleflight |
| Double charge | ledger unique (user, type, ref)；artifact unique key |

---

## 11. Observability

**Events（structured log／task_events）：**  
`task_id`, `attempt_id`, `correlation_id`, `provider_job_id_hash`（sha256 truncate，禁 raw key／PII／prompt）, `state`, `last_provider_state`, `poll_count`, `lease_expires_at`, `outcome`.

**Metrics（低 cardinality labels：`crew_class`｜`modality`｜`state`｜`provider`，禁 task_id）：**

- queue message age  
- time_in_state  
- last_progress_age  
- poll_failure_count（transient vs terminal）  
- stalled_count  
- late_completion_count  
- orphan_reservation_count  

**Alerts：** stalled > N；orphan reserved > 0；last_progress_age P99；workflow failed；DLQ depth。  
**Runbook：** stalled 查 getResponse → harvest／extend／fail+release；orphan reservation 對帳。

---

## 12. Test matrix

| Scenario | Acceptance | Command sketch |
|----------|------------|----------------|
| 2m slow success | succeeded；capture≤ceiling；1 submit | `vitest` fake clock + fake provider |
| 20m slow success | 跨多 sleep／tick；succeeded；無 false timeout | workflow test APIs `disableSleeps` 可選 + real delay sim |
| 60m slow success | 未觸 safety horizon；succeeded | config stub horizon |
| Progress advancing | 不 stalled | progress bumps |
| Progress stuck | →stalled；**reservation held** | freeze progress |
| Network partition | degraded→recover；不 release | fetch fail then ok |
| Consumer crash mid-poll | restart resume same job id | kill after submit persist |
| Duplicate delivery | single success；no double capture | dual workflow/queue |
| Webhook vs poll race | one terminal；one artifact | parallel inject |
| Late artifact after stalled | harvest；capture once | webhook after stall |
| Cancel | cancelled；release | user cancel API |
| Provider explicit fail | failed；release | error status |

Prefer **fake clock + fake Runware**；禁付費 live。現有：`runware.test.ts` POLL_TIMEOUT、`timeouts.test.ts`、`ledger.test.ts`。

---

## 13. Ordered implementation tasks（每項 ≤5 files）

| # | Task | Files (≤5) | Depends | Acceptance / verify |
|---|------|------------|---------|---------------------|
| 1 | Instrument poller：log state/progress/attempt；metrics hooks | `runware.ts`, `timeouts.ts`, new `generation-telemetry.ts`, tests | — | 單測見 structured fields；無行為變更 |
| 2 | Additive schema：generation run columns／table | new migration, types, read helpers | — | migrate local；無 destructive |
| 3 | Persist `provider_job_id` at submit；lease CAS stub | `runware.ts` submit paths, `tasks/service` thin glue, migration types | 2 | crash 後 DB 有 job id |
| 4 | Split poll：`checkOnce` vs loop；feature flag keep old loop | `runware.ts`, flag in `env.ts`, tests | 1–3 | flag off = 舊行為 |
| 5 | Stall≠fail：TASK_TIMEOUT／POLL_TIMEOUT → `stalled` hold reserve（flag） | `service.ts`, `ledger/service.ts`, `timeouts.ts`, tests | 3–4 | 超時不 release |
| 6 | Queue hardening：max_retries、DLQ、retry_delay | `wrangler.jsonc`, consumer retry policy, DLQ handler stub | — | config review；retry 不無限 |
| 7 | Thin path deterministic UUID | `dispatch.ts`, tests | — | retry 同 UUID |
| 8 | Workflow scaffold + submit/sleep/poll loop behind flag | new workflow module, `wrangler.jsonc`, `index.ts` export, flag | 4–6 | flag on：短任務 e2e mock pass |
| 9 | Webhook route + waitForEvent reconcile | routes, workflow, idempotency table | 8 | webhook harvest mock |
| 10 | Reconciler queue/cron | reconciler module, wrangler cron/queue | 5,8 | orphan／late completion 單測 |
| 11 | Observability dashboards + runbook doc | telemetry, `docs/tasks/…-runbook`（本目錄） | 1,10 | alert 條件可測 |
| 12 | Remove／raise fixed generation deadlines under flag default-on | `timeouts.ts`, `runware.ts`, tests | 8–10 | 20m mock success green |

**Rollout（amended）：** flag `GENERATION_ORCHESTRATOR=off|on`；**pilot only** Photo Restyle in `DURABLE_GENERATION_CREW_IDS`。`off` = pilot 走 legacy（telemetry `legacy_non_durable`），不 fail-close。Production 預設 off；staging 驗證後再 on。  
**Rollback：** flag off 停新 durable dispatch；in-flight Workflow + reconciler 繼續；schema 保留。  
**禁止：** drop column、強制改 ADR-0012／lifecycle、production 未驗證就 on、對未遷移 multi-stage 宣稱已耐久、Workflow 內呼叫 `executeTask`/`submitAndPoll*`。

---

## 14. Config / schema / telemetry changes（摘要）

**Config / wrangler**

- `queues.consumers[]`: `max_retries`, `dead_letter_queue`, `retry_delay`
- `workflows`: `GenerationOrchestrator` binding
- optional `limits.cpu_ms` if mux CPU-heavy
- vars: stall／horizon／backoff／orchestrator mode（非 secret）

**Schema（additive）**

- `task_generation_runs` 或 `task_steps` 新欄位（§7）
- 可選 `provider_webhook_receipts`（idempotent delivery id）

**Telemetry**

- §11 events/metrics；禁 secrets／PII／raw prompts

---

## 15. Conflict avoidance with Official Crew Lifecycle（ADR-0012）

- **不改** `worker/src/crew-lifecycle/**`、launch checker、assistant-eval。
- Capability adapters 仍負責 **preflight constraints**；本計畫只改 **執行中 durable wait**。
- Capture／release 仍走現有 ledger；lifecycle checker 的 quote／reserve／capture 語意保持。
- 新文件僅本 task doc；日後若升 ADR，另開 `docs/adr/00xx-…`，不塞進 0012。

---

## 16. Production gate recommendation

| Question | Answer |
|----------|--------|
| 立即全面擋 production？ | **否** |
| 應擋什麼？ | 未落地 Phase 1–2 前，**避免**承諾／上架 **常態 >10–12m** 的生成；production Queue 監控 consumer duration／task failed timeout 率 |
| 何時可解除 Critical？ | Task **不再**固定 wall fail+release；provider_job_id 可 resume；stall hold reservation；Queue DLQ 存在 |

---

## 17. Primary source link list（copy）

- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/runtime-apis/context/
- https://developers.cloudflare.com/workers/wrangler/configuration/
- https://developers.cloudflare.com/queues/configuration/javascript-apis/
- https://developers.cloudflare.com/workflows/reference/limits/
- https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/
- https://developers.cloudflare.com/workflows/build/workers-api/
- https://developers.cloudflare.com/durable-objects/api/alarms/
- https://developers.cloudflare.com/workers/observability/
- https://developers.cloudflare.com/workers/best-practices/workers-best-practices/
- https://runware.ai/docs/platform/task-polling
- https://runware.ai/docs/platform/webhooks
