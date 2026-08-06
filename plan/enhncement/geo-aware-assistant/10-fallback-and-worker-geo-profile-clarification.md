# 10 — Fallback／Worker geo profile 澄清（CODE 真相）

> **日期**：2026-08-04  
> **依據**：`worker/src/geo/**`、Planner／My Crew validate／Quote、`dispatch.ts` Lane B、seed catalog inventory、vitest（見 §7）  
> **目的**：用白話對齊「用戶心智模型」vs「Phase 1 實際做了什麼／刻意不做什麼」  
> **不 commit 程式**；本檔為決策／smoke 用澄清

---

## 0. 一句話結論

Phase 1 **會在 `GEO_ROUTING_MODE=enforce` 時用 geo denylist 擋 Gemini（asia／unknown）並回 `WORKER_GEO_UNAVAILABLE`**；執行期 region-403 **只試同 logical model 的其他 binding，絕不靜默換成 DeepSeek／Kimi**。  
**Phase 1b（已落地）**：Quote／validate deny 附同 capability class 的 `suggested_worker_refs[]`；seed 新增 asia-safe `writer.mid.deepseek-v4-flash`。見 [`11`](./11-phase1b-suggest-and-asia-writers.md)。  
Catalog **沒有** per-worker `geo_profile` 欄位——政策是 **seed denylist + runtime 對 id／logical_model／bindings 做 substring 比對**。

---

## 1. 用戶心智模型 vs 實際 code（shadow／enforce）

用戶期望：

1. **知道位置** → 用 geo **過濾所有** models／workers  
2. **不知道** → 當 Asia（`asia_primary`）  
3. **過濾後沒有可用路徑** → 顯示錯誤  

| 步驟 | 用戶期望 | `GEO_ROUTING_MODE=shadow`（**預設**） | `GEO_ROUTING_MODE=enforce` |
|------|----------|--------------------------------------|----------------------------|
| 1. 知道位置 | 過濾全部 | **不算／不擋**（`apply=false`）。仍會 normalize country＋tier（供 shadow 觀測），但 Planner／validate／Quote **不剔除** | **會擋**——但 Phase 1 seed **只對 `asia_primary` 套 Gemini denylist**；`US` 等 `other_known` **允許** Gemini |
| 2. 不知道（缺／`XX`／`T1`） | → `asia_primary` | tier 算成 `asia_primary`，**仍不擋** | tier=`asia_primary` **且擋 Gemini**（與已知 HK／TW 同規則） |
| 3. 無可用路徑 | 顯示錯誤 | 不會因 geo 擋；可能一路走到 provider region-403，再 fail closed | My Crew validate／Quote → `WORKER_GEO_UNAVAILABLE`；Lane B region-403 耗盡同模型 binding → 同 code + `NEEDS_REQUOTE` |

**修正用戶模型的兩點（誠實）：**

- 「過濾 **全部** models」在 Phase 1 **不是**完整 matrix——是 **asia_primary 下的 Gemini 家族 denylist**；其他模型預設放行（除非之後擴 seed）。  
- 「不知道 → Asia」：normalize **永遠**如此；但 **只有 enforce 才影響產品路徑**。預設 shadow ≈「行為像沒開 geo 過濾」。

```mermaid
flowchart TD
  A[Request] --> B[read cf.country / CF-IPCountry mock]
  B --> C[normalizeCountry]
  C -->|缺 XX T1 invalid| D["country=unknown<br/>tier=asia_primary"]
  C -->|HK TW JP …| E[tier=asia_primary]
  C -->|US …| F[tier=other_known]
  D --> G{GEO_ROUTING_MODE}
  E --> G
  F --> G
  G -->|off / shadow| H["apply=false<br/>不過濾消費者路徑"]
  G -->|enforce| I["apply=true<br/>evaluateWorkerGeoEligibility"]
  I -->|asia_primary + gemini surface| J[deny]
  I -->|其他 / other_known Gemini| K[allow Phase1]
  J --> L[Planner 剔除 / Quote WORKER_GEO_UNAVAILABLE]
```

---

## 2. 「Lane B：gemini writer fails closed without cross-model swap」白話

這是 **vitest 裡一個（可 skip 的）live 測試名稱**，不是產品文案。意思是：

> 對 `writer.mid.gemini-3.5-flash-lite` 真打 OpenRouter：  
> - 若該區允許 Gemini → 主 binding **成功**也算過；  
> - 若拿到 region-403 → **只**在同一個 Gemini logical model 的 bindings 內重試；  
> - **不會**再偷偷改打 DeepSeek／Kimi；失敗則 `WORKER_GEO_UNAVAILABLE`（`failure_kind: NEEDS_REQUOTE`）。

### 三個失敗／fallback 時刻（務必分開）

| 時刻 | 用戶要什麼 | Phase 1 **實際** |
|------|------------|------------------|
| **Pre-quote／Planner palette** | 不提供被擋模型；同能力有替代就列出 | **過濾／剔除**（enforce）；Planner allowlist 含 asia-safe writer；deny 路徑附 `suggested_worker_refs`（**不**自動改 Crew） |
| **Quote-time** | 含被擋 Worker 的 Crew 不能報價；最好建議替換 | **validate deny** → `WORKER_GEO_UNAVAILABLE` + `details.suggested_worker_refs[]`；**不**自動換 worker |
| **Post-quote execute（region-403）** | 「failback」 | **同 logical model binding** ✅；**跨模型 silent swap** ❌（`LANE_B_REGION_FALLBACK_MODELS = []`） |

```mermaid
sequenceDiagram
  participant U as User / Task
  participant Q as Quote snapshot
  participant D as Lane B dispatch
  participant OR as OpenRouter

  U->>Q: Quote 凍結 logical_model + bindings
  U->>D: execute writer.mid.gemini-…
  D->>OR: binding #1 gemini
  OR-->>D: 403 region
  D->>OR: binding #2 same logical gemini (if any)
  alt 仍 403 / 無更多 binding
    D-->>U: WORKER_GEO_UNAVAILABLE + NEEDS_REQUOTE
    Note over D,U: 禁止注入 DeepSeek/Kimi
  else 同模型 alt 成功
    D-->>U: ok（仍是 Gemini logical）
  end
```

**「fails closed」** = 沒有合法同模型路徑就 **明確失敗＋要求 requote**，不是假裝成功。  
**「without cross-model swap」** = 刻意拿掉舊的跨 logical-model region fallback（曾與 ADR-0008／「無 silent paid recovery」衝突）。

---

## 3. Fallback 矩陣：已做／未做／刻意禁止

| 行為 | 狀態 | 說明 |
|------|------|------|
| Quote **前**同 capability class **建議**替代 Worker（例：Gemini writer → DeepSeek writer）再 requote | **已做**（Phase 1b） | `suggested_worker_refs`／`suggested_worker_ids` on `WORKER_GEO_UNAVAILABLE` details；**不** silent swap |
| Planner palette 隱藏 geo-denied Workers | **已做**（enforce） | `listPlannerWorkerContext` + `evaluateWorkerGeoEligibility` |
| My Crew create／patch／validate 擋 geo-denied | **已做**（enforce） | `assertValidMyCrewSteps` → `resolveMyCrewStepsForExecution` |
| My Crew Quote 擋 geo-denied／空 bindings | **已做**（enforce） | `createQuote` My Crew 路徑傳 `geo` |
| Official Crew Quote 套同一套 geo | **缺口** | `createQuote` 走 official 時 **不**呼叫 `resolveMyCrewStepsForExecution`／geo（仍可報出含 Gemini writer 的官方 recipe） |
| Execute：同 logical model 下一 binding | **已做** | `dispatch.ts` Lane B loop |
| Execute：region-403 → 跨 logical（Gemini→DeepSeek） | **刻意禁止** | 空 `LANE_B_REGION_FALLBACK_MODELS`；回 `NEEDS_REQUOTE` |
| 「用戶可知道還能用哪些模型」API／UI | **部分** | enforce 下 Planner allowlist = 可見集合；**無**獨立「geo catalog」端點；用戶仍只見 Role-forward（非 model ID） |

### Writer 覆蓋（Phase 1b）

Seed 現有 **兩名** `runtime_ready` writer：`writer.mid.gemini-3.5-flash-lite`（Gemini）與 **`writer.mid.deepseek-v4-flash`（Asia-safe）**。  
enforce + `asia_primary`／unknown 時 Planner **拿掉 Gemini writer**，**保留** DeepSeek writer；deny 路徑會建議後者。

---

## 4. Worker「geo profile」覆蓋：有沒有？

### 答案：**沒有 per-worker geo_profile 欄位；是 seed-only denylist + runtime 推導**

- Catalog worker 有：`id`、`logical_model_id`、`model_route`、`bindings[].provider_model_id` 等。  
- **沒有** `geo_profile`／`geo_tags`／`asia_primary` 標籤寫在每個 worker 上。  
- `worker/src/geo/seed-policy.ts`：

  - `ASIA_PRIMARY_LOGICAL_MODEL_DENY = ['gemini']`  
  - `ASIA_PRIMARY_MODEL_ID_DENY = ['gemini', 'google/gemini', 'google:gemini']`  
  - `COUNTRY_EXTRA_MODEL_DENY` Phase 1 為空  

- `evaluateWorkerGeoEligibility` 對 **任意** worker 候選做 substring 比對；無 denylist 命中 → **eligible**（Gate B stub 恆 true）。

### Inventory（seed，2026-08-04）

| 集合 | 數量／名單 |
|------|------------|
| Catalog workers 總數 | **49** |
| `runtime_ready === true` | **14**（含 `writer.mid.deepseek-v4-flash`） |
| asia_primary／unknown **會被 deny**（surface 含 `gemini`） | `writer.mid.gemini-3.5-flash-lite`（ready）、`researcher.senior.gemini-3.1-pro-preview`（ready）、`planner.assistant.gemini-3.5-flash-lite`（未 ready） |
| 其餘 workers | **無專屬 geo 標籤**；Phase 1 下 HK／unknown／US 皆 eligible（除非日後擴 denylist） |
| `other_known`（例 US） | Phase 1 **不**套 asia Gemini denylist → Gemini **可**用 |

**改模型／類似做法是否容易？**  
- **擋新 fragile 模型**：擴 `seed-policy.ts` substring（或之後 policy registry）即可，**不必**先幫 49 個 worker 填 profile。  
- **「這個 worker 屬於 asia_primary 友善」**：目前是 **隱式允許**（不在 denylist），不是顯式 tag——完整 ACR／binding policy SSOT 仍屬後續 phase。

---

## 5. 接線現況（code paths）

| 路徑 | 檔案 | enforce 行為 |
|------|------|----------------|
| Country／mode | `location-context.ts`、`mode.ts`、`normalize.ts`、`market-tier.ts` | shadow 預設；僅 `enforce` → `apply=true` |
| Planner allowlist | `planner/worker-context.ts` ← chats routes 傳 `geo` | 剔除 ineligible |
| My Crew validate | `crews/validate-steps.ts` ← routes | `WORKER_GEO_UNAVAILABLE` |
| My Crew Quote | `pricing/my-crew-quote.ts` ← `quotes/service.ts` | 同上 + binding filter |
| Official Quote | `quotes/service.ts` else 分支 | **未套 geo**（已知缺口） |
| Lane B execute | `execute/dispatch.ts` | 同模型 binding；region-403 → fail closed |

錯誤常數（`filter.ts`）：

- `WORKER_GEO_UNAVAILABLE` — 區域不可用／需改 Crew 或 requote  
- `NEEDS_REQUOTE` — 作為 `details.failure_kind`（execute）  
- 訊息明確：**no silent model swap**

---

## 6. Smoke test checklist（本機／mock；不需 VPN）

### 6.1 單元／整合（必跑）

```bash
cd /Users/bernard/Desktop/btai_v2

npx vitest run \
  worker/src/geo \
  worker/src/planner/worker-context.test.ts \
  worker/src/execute/execute.test.ts \
  worker/src/pricing/my-crew-quote.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/tasks/my-crew-quote-task.test.ts \
  worker/src/orchestration-integration.test.ts
```

**2026-08-04 實跑**：7 files、**63 tests passed**。

重點用例對照：

| 測試意圖 | 檔案／名稱 |
|----------|------------|
| unknown／XX → asia_primary | `geo-policy.test.ts` normalize |
| enforce 擋 Gemini；shadow 不擋 | geo + `worker-context.test.ts` |
| My Crew 含 Gemini → `WORKER_GEO_UNAVAILABLE` | `geo-policy.test.ts` resolve |
| region-403 **不**跨模型 | `execute.test.ts`「does NOT cross-logical-model…」 |
| 同模型雙 binding 403→成功 | `execute.test.ts`「same-logical-model binding fallback…」 |
| Live OR（可選） | `execute.test.ts` skipUnless `OPENROUTER_API_KEY`：「fails closed without cross-model swap」 |

可選 live（**仍不需 VPN**；結果依帳號 egress 區而定）：

```bash
OPENROUTER_API_KEY=… npx vitest run worker/src/execute/execute.test.ts -t "Lane B live region"
```

### 6.2 本地 wrangler enforce + mock country

```bash
# .dev.vars（或 wrangler vars）
GEO_ROUTING_MODE=enforce
```

本機 `request.cf` 常缺 country 時，code 會讀 header（**僅 cf 缺時**）：

```http
CF-IPCountry: HK
CF-IPCountry: XX
CF-IPCountry: US
```

建議手動對照：

| Header | 預期 tier | enforce 預期 |
|--------|-----------|--------------|
| （省略） | `asia_primary`（unknown） | Gemini 不可進 Planner／不可 Quote My Crew |
| `HK`／`TW` | `asia_primary` | 同上 |
| `XX` | `asia_primary` | 同上 |
| `US` | `other_known` | Phase 1 **允許** Gemini |

API 觸點（需已登入／既有流程）：

1. Chat／Planner 建 crew — allowlist 不應含 Gemini writer（enforce + asia／unknown）  
2. `POST /my-crews` 含 Gemini writer ref → 400 `WORKER_GEO_UNAVAILABLE`  
3. `POST /quotes` My Crew 同上  
4. Task 執行若仍拿到舊 snapshot 且 provider 403 → `WORKER_GEO_UNAVAILABLE` + requote 語意（非換模型成功）

**不必**為 Phase 1 開 VPN；CF 真實 country 與 OpenRouter 真 403 可留 staging 切 enforce 前再驗。

---

## 7. 建議的下一步

1. ~~Catalog asia-safe writer~~ → **已做**（見 [`11`](./11-phase1b-suggest-and-asia-writers.md)）  
2. ~~Quote／validate `suggested_worker_refs`~~ → **已做**  
3. **Official Crew Quote**：與 My Crew 同一 geo 閘門（或官方 asia 變體 recipe）— **仍開**  
4. 可選：worker 上顯式 `market_tags: ['asia_primary']`；Frontend 一鍵套用 suggestion  

---

## 8. 與 README／09 的關係

- 政策裁決仍以 [`08`](./08-decision-fail-policy-and-flows.md) 為準。  
- 測試矩陣摘要見 [`09`](./09-phase1-test-report.md)。  
- **本檔**專答：fallback 三時刻、心智模型對照、geo profile 有無、smoke 指令。
