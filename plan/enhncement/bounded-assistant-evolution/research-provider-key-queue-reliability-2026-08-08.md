# Research: Provider key fairness queue + media reliability

> **日期**：2026-08-08  
> **性質**：**文件計畫 only** — **不**實作、**不** deploy、**不** commit  
> **狀態**：**FINAL decision** for this topic（建議方案已鎖；實作排入 roadmap P0／P1／P3）  
> **權威邊界**：`CONTEXT.md` · ADR-0004／0008（Quote→Reserve→Capture≤ceiling／Release）· ADR-0013 **pilot-only** · ADR-0015 · Role-forward · BAE hard invariants  
> **對應路線圖**：[`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md)（本決策併入後標記為 provider-queue FINAL）  
> **外部錨點**：[Runware Rate Limits](https://runware.ai/docs/platform/rate-limits) · [Runware Task Polling](https://runware.ai/docs/platform/task-polling) · [OpenRouter Limits](https://openrouter.ai/docs/api/reference/limits) · [CF Queues concurrency](https://developers.cloudflare.com/queues/configuration/consumer-concurrency/) · [CF DO rate limiter](https://developers.cloudflare.com/durable-objects/examples/build-a-rate-limiter/)

---

## 0. Executive verdict（給 Bernard）

**單一把 OpenRouter／Runware API key 服務全體用戶是可接受的商業模型**——產業上 SaaS 幾乎都這樣做；**需要的不是「每人一把 key」，而是平台側的公平入場閘（admission）＋有界重試＋誠實排隊 UX**。  
OpenRouter **明確**：多 key／多帳號**不會**提高 rate capacity；Runware **建議**客戶端維持約 **2–4 並發**，否則共享佇列延遲飆升、429／503／逾時。

**btai 推薦（分期 hybrid，增強現有 Quote→Start→poll→Capture，不換 runtime）：**

1. **P0**：量測＋誠實——媒體 smoke 基線、legacy 逾時文案、Task／專員列顯示「排隊中／等待產能」（非假執行）。  
2. **P1**：Role-forward 產能／health 表面（與 geo Waiting 同一套狀態語彙）。  
3. **P3（主工程）**：**Provider Fairness Gate** = 既有 `TASK_QUEUE` 派發 + **Durable Object 信號量／token-bucket（per provider key）** + **Quote ceiling 內有界自動重試**；媒體長等仍以 ADR-0013 路徑為 eventual，**擴 `DURABLE_GENERATION_CREW_IDS` 另開 pilot／out of band**。

**一句對照：** 用戶痛的「影片／圖像失敗要一直重試」＝（A）legacy wall 假失敗 +（B）無入場閘導致踩爆 Runware 共享佇列 +（C）暫態失敗未在 ceiling 內自動恢復 → 解法是 **排隊可見 + 有界重試 +（後期）durable poll**，不是換 key 池當銀彈。

---

## 1. Bernard 三問題 → 對應

| # | 問題 | 結論 |
|---|------|------|
| 1 | 單 key 要服務全員——要 queue 還是更好 pattern？ | **要平台側 fairness admission（queue＋semaphore）**；key pool **不是**提速銀彈（OR 無效；Runware 頂多隔離 blast／議價）。 |
| 2 | 影／圖生成失敗、用戶狂重試 | 根因疊加：legacy `submitAndPoll` wall、Queue consumer 可水平擴到遠超 Runware 建議並發、暫態 429／503 常變終態 `failed`＋Release、UX 無「排隊／自動恢復」。 |
| 3 | 對齊產業後增強現有路徑 | **增強** Quote→Reserve→`TASK_QUEUE`→execute／poll→Capture；抄 CF Queues＋DO limiter＋產業 backoff／circuit；**不**換 BullMQ／CrewAI；**不**在本決策擴 ADR-0013 allowlist。 |

與四痛映射：失敗／重試主打 **① 不順** + **④ 多情境失敗**；產能排隊偶發 **② 地區／不可用**（geo 與 provider capacity 都顯示 Waiting）；**③ 請求保真**僅在「靜默換模型求過」時被違反——本方案**禁止**該捷徑。

---

## 2. 現況診斷（repo 事實）

### 2.1 單 key、多租戶

- Env：`OPENROUTER_API_KEY`、`RUNWARE_API_KEY`（平台 secrets；consumer 永不看見）。  
- Planner／文字：OpenRouter primary → Runware text fallback（Assistant＝平台成本）。  
- 官方影像／影片 binding：Runware（CONTEXT）。  
- **沒有** per-user provider key；**沒有**跨 isolate 的「全球並發上限」專門對 provider submit。

### 2.2 已有的「queue」≠ provider fairness

| 機制 | 做什麼 | 缺口 |
|------|--------|------|
| `TASK_QUEUE`（CF Queues；`max_retries: 5`；**無** `max_concurrency`） | Task 背景執行；at-least-once；DLQ | Consumer 可自動擴到很高並發 → **可同時 stampede Runware** |
| `submitAndPoll*`（legacy 多數媒體） | 同一次 invocation 內長 poll（圖 ~10m／影 ~15m） | 與 `TASK_WALL` 12m、`MEDIA_STEP` 10m 重疊 → **假失敗＋Release**（ADR-0013 已寫） |
| ADR-0013 Workflow（pilot） | submit／check／sleep；**禁止**包 `executeTask`／`submitAndPoll*` | **僅** `official.photo-restyle-size-pack`；flag 預設 off |
| Provider health／circuit（KV／memory；3 failures → open 5m） | 擋已知壞 binding | **不**限流並發；半開 probe ≠ fairness queue |
| `failure-classify` 429／5xx → `temporary_unavailable` | 分類正確 | 多數路徑仍 **終態失敗**，靠用戶手動重開 Task |
| Credits | Capture≤ceiling；fail→Release；付費 recovery＝新 Quote | 正確；但「用戶狂點重試」＝多次 Reserve 摩擦＋信任損 |

### 2.3 用戶體感鏈（影／圖）

```text
Start → Reserve → TASK_QUEUE 接受
  →（無 provider 入場閘）→ 多 Task 並行 submit Runware
  → 延遲↑／429／503／POLL_TIMEOUT／TASK_WALL
  → Task failed + Release（或假失敗）
  → 用戶手動再 Quote／Start（或同頁狂重試）
  → 再次 stampede
```

這與 Runware 文件「客戶端應自我限流 2–4 並發、否則佇列飽和」高度吻合；也與 UX audit **P0-1**（短片／重圖假失敗）一致。

### 2.4 與 Credits 的張力（必須先釘死）

| 行為 | 允許？ | 理由 |
|------|--------|------|
| 同 Task、同 logical model、同已 Quote 的 `max_retries` 內，對 **暫態** 失敗自動再試 | ✅ | P3-D 已規劃；Capture 仍 ≤ ceiling |
| 排隊等待入場時 **持續 hold Reserve** | ✅ | 用戶已付「預留」；UI 必須顯示 queued，避免以為扣死 |
| 每次自動重試都 **新 submit** 且可能倍增 provider 成本 | ⚠️ 僅在 ceiling／`max_retries` 內 | 超過 → `NEEDS_REQUOTE`，**禁止** silent 加價 |
| 重試時 **換更高 tier／跨 logical model** | ❌ | 違反 ADR-0008／Role-forward／fast-quality |
| 逾時後 Release，但 provider job 仍在跑，用戶再 Start 又開一單 | ❌（產品應避免） | 假失敗＋雙重 spend；durable／resume cursor 才是正解（ADR-0013 later） |

---

## 3. 外部產業對照（濃縮）

### 3.1 Runware

- **無硬性 RPM 牆**；模型共享佇列；滿載 → 延遲↑、偶發 429／503／504。  
- **建議並發 2–4**；爆量應客戶端 throttle。  
- 長任務：`deliveryMethod: async` + `getResponse` poll；**指數退避**；可 webhook。  
- 上游（Seedance 等）自己的限流會表現成 Runware 錯誤。

### 3.2 OpenRouter

- **多 key／多帳號不提高 rate limits**（全球容量治理）。  
- 付費模型：平台側通常無硬 RPM；**上游**仍可 429。  
- 免費變體：有 RPM／RPD；429 應 backoff + `Retry-After`。  
- 多 key 用途：spend cap、環境隔離、輪換——**不是**吞吐銀彈。

### 3.3 多租戶 AI 產品常見型態

| Pattern | 典型用途 | 對 btai |
|---------|----------|---------|
| Job queue + **global concurrency cap** | 保護 upstream | ✅ 必要（對齊 Runware 建議） |
| Token／leaky bucket per key | 平滑 burst | ✅ DO 實作 |
| Fair queue per tenant | 防單一用戶霸佔 | ✅ 建議（user_id 權重／配額） |
| Circuit breaker | 已知壞路由 | ✅ 已有；保留 |
| Idempotent retry + jitter | 暫態 | ✅ 強化 |
| Provider key pool | 隔離／議價 | 🟡 次要；OR 無效於 rate |
| Workflow／durable poll | 長媒體 | ✅ 已有 pilot；擴張 **later／out of band** |
| BullMQ／Redis 自建 | Node 長駐 | ❌ 與 CF Workers 不合；已有 Queues |

### 3.4 Cloudflare 原語怎麼選

| 原語 | 適合 | 不適合 |
|------|------|--------|
| **Queues** | Task 派發、重試、DLQ、削峰 |  alone 當「全球 2–4 Runware slots」（缺精確跨 consumer 計數，除非 `max_concurrency` 粗限） |
| **DO semaphore／token-bucket** | **精確** per-provider 並發／速率 | 長 poll 堵在 DO 裡（會串行化整條等待鏈） |
| **Workflows** | 長等 poll／sleep（ADR-0013） | 當公平佇列本身；且 **勿**包 `submitAndPoll*` |
| In-process semaphore | 單 isolate 測試 | **生產多 isolate 無效** |

**產業共識落點：** Queue 承載工作項；**DO 做入場閘**；長等用 Workflow sleep——與 ADR-0013 精神一致。

---

## 4. Options matrix

| 方案 | 摘要 | Credits／UX | 複雜度 | 對 Bernard 影圖痛 | Verdict |
|------|------|-------------|--------|-------------------|---------|
| **A. No queue（維持現狀）** | 僅靠 Runware／OR 自身排隊 | 假失敗→用戶手動重試→多次摩擦 | 低 | 不改善 | **Reject** 作主線 |
| **B. 只調 CF Queue `max_concurrency`** | 粗限 consumer 數 | 排隊變長但無 per-user 公平；狀態可能仍「執行中」 | 低 | 部分減 stampede | **P0 可用的止血**，不足當終態 |
| **C. 新 CF Queue「provider-submit」** | 雙層 queue | 需設計 hold／進度；易與 Task queue 重複 | 中 | 中 | 可選實作細節，非必需獨立產品 queue |
| **D. Workflow 當唯一編排** | 全部媒體進 ADR-0013 | 正確長等；但 allowlist 擴張＝另開 pilot | 高 | 對長等極佳 | **Later／out of band**；**不**塞進本決策「完成」 |
| **E. DO semaphore／token-bucket（per provider）** | submit 前 `acquire`；滿則 Task＝`queued_for_capacity` | Reserve 持有；UI「排隊」；釋放 slot 後繼續 | 中 | **直接對齊 Runware 2–4** | **Adopt（核心）** |
| **F. Multi-key pool** | 多 OR／RW key round-robin | OR **不**加吞吐；RW 或有帳號級公平／blast 隔離 | 中＋ops | 弱／誤導 | **Defer**；僅 ops 隔離／議價時 |
| **G. Hybrid（推薦）** | B 粗限 + E 精確閘 + ceiling 內 retry + UX queued；D 維持 pilot | 對齊 fail-closed；用戶少手動重試 | 中 | **最佳 ROI** | **FINAL** |

---

## 5. Recommended approach for btai（FINAL · 分期）

### 5.1 架構心智（增強現有路徑）

```text
Quote → Reserve → Start
  → TASK_QUEUE（既有；可設 max_concurrency 粗限）
  → execute step
      → Provider Fairness Gate（DO：runware / openrouter）
           acquire slot（公平：FIFO 或 per-user 配額）
           │ 等待中 → Task／專員狀態 = queued（Role-forward）
           └ 取得 → submit（prefer 既有 provider job id）
                → legacy poll 或（pilot）Workflow check/sleep
                → 暫態失敗 → 有界 retry（同 ceiling／max_retries）
                → 成功 Capture≤ceiling ｜ 終態失敗 Release ｜ 超限 NEEDS_REQUOTE
```

**不**引入第二套「用戶 Credits queue」；Credits 語意不變。  
**不**把 OpenRouter／Runware／model ID 暴露給用戶（Markets／Admin 既有規則除外）。

### 5.2 Phase 對應（寫進 roadmap）

| Phase | 工作 | 驗收（工程可測） |
|-------|------|------------------|
| **P0（Smooth）** | 媒體 smoke 基線；legacy「可能逾時」誠實句；專員／Task 狀態加 **queued／等待產能**（可先於真實 DO，用「系統繁忙」文案＋telemetry）；可選 `max_concurrency` 粗限 staging 實驗 | 假「執行中」↓；有延遲／429／timeout 計數儀表 |
| **P1（Regional／availability）** | 產能不可用與 geo Waiting **同一狀態機**（S6）；Admin 可見 queue depth／circuit；consumer 只見「稍候／此能力暫忙」 | Waiting 正確率；無 model leak |
| **P3（Failure reduction）** | **實作 DO Fairness Gate**；`max_retries` within ceiling；idempotent resume（同 `taskUUID` 優先於新 submit）；超限 → `NEEDS_REQUOTE` productization；與 P3-D／P3-E 合流 | 媒體 first-pass↑；手動重試率↓；Capture≤ceiling 零回歸；單一用戶無法霸佔全部 slots |
| **Later（out of band）** | 逐 Crew 擴 ADR-0013；Runware webhook；與 sales 談 dedicated capacity；key pool 僅 blast／spend | **不**作為本 roadmap P3 完成條件 |

### 5.3 UX 規則（Role-forward）

| 情況 | 用戶看見 | 用戶看不見 |
|------|----------|------------|
| 等 DO slot | 「排隊中／等待製作產能」+ 專員 Waiting；進度 `k/N` 不變 | Runware queue、key、model |
| Ceiling 內自動重試 | 「製作中（自動重試中）」或步驟 log 人話「暫時繁忙，正在重試」 | 429、provider 名 |
| 超限／需改圖 | `NEEDS_REQUOTE`／差價／一鍵新 Quote | silent Capture 變化 |
| Geo deny | 既有「此區暫不可用」 | 與產能排隊文案可共用 Waiting，但 error_code 可分 |

**自動重試 vs 用戶可見 requote：**

- **自動**：僅 `temporary_unavailable`／可恢復 timeout／網路；同 logical model；次數 ∈ Quote 凍結的 `max_retries`；usage 累加仍 ≤ ceiling。  
- **Requote**：換人、換步驟、超 ceiling、region-403、content_policy、config 錯誤。

### 5.4 Credits 對帳規則（實作契約）

1. **入場排隊不 Capture、不 Release**——維持 Reserve。  
2. **每次 provider submit** 必須可歸因到 `task_id` + `attempt` + `stage`；自動重試優先 **poll 既有 job**，避免雙計費。  
3. Quote 時可把「最壞暫態重試」的 usage **bake 進 ceiling**（或明示 `max_retries` 與 worst-case units）；早期成功則 Capture 實用、Release 差額（既有 ledger 語意）。  
4. 禁止「重試時升 model／升 tier」偷吃 ceiling。  
5. Durable pilot finalize 仍 **single-owner**（ADR-0013）；Fairness Gate 只包在 submit 前，不雙 owner Capture。

### 5.5 Kill criteria（何時改判）

| 訊號 | 動作 |
|------|------|
| DO Gate 後 p95 入場等待 > 產品可接受（建議先訂 staging SLO，例影 10m／圖 3m 含生成）且放棄率升 | 調高 slot（若 Runware 延遲仍健康）或拆 **media vs text** queue；或啟動 dedicated capacity 商務 |
| Circuit 長期 open（非 geo） | 查 upstream／binding；**不** silent 換 logical model |
| Capture／Release 回歸或雙 submit 雙計費 | **立即 rollback Gate 的 auto-retry**；保留粗 `max_concurrency` |
| OpenRouter 付費路徑仍大量 429 | 檢查上游偏好／fallback **同 logical model**；**不**開多帳號「刷限」 |
| 誤以為「多 key 變快」投入 pool | **Kill pool 專案**；改看本檔 §3.2 |

### 5.6 工程師實作索引（免重研）

| 主題 | 讀／動 |
|------|--------|
| Legacy poll／wall | `worker/src/providers/runware.ts`（`RUNWARE_*_POLL`）；`execute/timeouts.ts`；ADR-0013 |
| Task 派發 | `worker/src/queue/*`；`wrangler.jsonc` queues（加 `max_concurrency` 實驗） |
| Circuit | `worker/src/providers/health.ts`；`failure-classify.ts` |
| Durable（勿擴 allowlist） | `worker/src/generation/`；`DURABLE_GENERATION_CREW_IDS` |
| Requote／retry 產品 | `tasks/needs-requote*`；roadmap P3-D／E |
| 新模組（建議名） | `worker/src/providers/fairness-gate/`（DO binding `PROVIDER_FAIRNESS`；keys：`runware`／`openrouter`） |

**建議預設 slot（可 env 化）：** Runware media submit **3**（落在官方 2–4）；OpenRouter text **較寬**（付費無硬 RPM，仍建議有上限防 DDoS／成本尖峰）。Video vs image 可分子 bucket。

---

## 6. What NOT to do

1. **無界自動重試**或無 `max_retries` 的 while-true。  
2. **靜默 mid-Task 升模型／升職級／MoA／best-of-N** 未進 Quote。  
3. 用 **多 OpenRouter 帳號**「規避」限流（文件聲明無效且有 ToS／ops 風險）。  
4. 把 **BullMQ／自建 Redis queue** 當 CF 替代（重複造輪）。  
5. **In-process only** semaphore 當生產公平閘。  
6. 在 Fairness Gate 裡 **長時間 poll**（應 acquire→submit→release slot→另處 poll；或 Workflow sleep）。  
7. **擴 `DURABLE_GENERATION_CREW_IDS`** 當本決策的完成條件（須 per-stage pilot；**later／out of band**）。  
8. Consumer UI 露出 **provider／key／model ID／429 原文**。  
9. 排隊時 **提前 Capture** 或失敗時 **漏 Release**。  
10. 將 geo deny 與產能排隊混成「請換 VPN」（CONTEXT／ADR-0015 禁止）。

---

## 7. 與既有研究／路線圖的銜接

| 來源 | 銜接 |
|------|------|
| UX P0-1 | 本決策解釋「為何狂重試」並給平台側解法 |
| Fast-quality | 重試≠品質升級；品質仍 Quote-time SKU |
| Geo／ADR-0015 | Waiting 狀態共用；region-403 仍 `NEEDS_REQUOTE` |
| ADR-0013 | Fairness Gate **相容**；長等正解仍是 Workflow——擴張另票 |
| Roadmap P3-D | Ceiling retries **吸收進** Fairness＋idempotent resume |
| Kimi §2.1 S6 | Waiting vs Executing 誠實——產能排隊直接餵給專員列 |

---

## 8. 修訂紀錄

| 日期 | 變更 |
|------|------|
| 2026-08-08 | 初稿＝FINAL：診斷、options、hybrid 推薦、Credits／UX／kill、對齊四痛與 P0／P1／P3 |
