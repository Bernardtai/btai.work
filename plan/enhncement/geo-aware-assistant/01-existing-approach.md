# 01 — 現況做法（Existing Approach）

> 說明今天 repo **實際**如何選 Worker／模型／處理 region 錯誤；並標出與目標方案的差距。

---

## 1. 產品不變式（CONTEXT／ADR）

| 不變式 | 來源 |
|--------|------|
| 生產 AI：Runware + OpenRouter；SiliconFlow 棄用 | `CONTEXT.md`；ADR-0008 |
| Worker = 角色；用戶只選職級；**永不**露 model ID | `CONTEXT.md` Language／Worker |
| Fallback = **同 logical model、不同 provider binding**；不比 rate basis 更貴 | ADR-0008 §2 |
| Quote → Reserve → Capture → Release；Capture ≤ ceiling | ADR-0004／0008 |
| Planner allowlist：`active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open` | `CONTEXT.md` |
| Assistant 回合 = 平台成本（不扣 Credits） | `CONTEXT.md` |
| Planner primary：`deepseek/deepseek-v4-flash-0731` → Runware `deepseek:v4@flash` | `CONTEXT.md`；`openrouter-planner.ts` |
| 無 silent paid recovery；跨模型／Worker recovery → 新 Quote | `CONTEXT.md`；`replan-remaining.ts` |
| Official Crew 上架走 Launch Standard（ADR-0011／0012） | `CONTEXT.md` |
| Durable generation 僅 pilot（ADR-0013） | `CONTEXT.md` |

---

## 2. 執行拓撲（今天）

```text
Consumer / Admin
    │
    ▼
Worker（Cloudflare）HTTP / Queue
    │
    ├─ Catalog（published）── model_routes + bindings + rate_cards
    │
    ├─ Planner（Assistant）── OpenRouter DeepSeek → Runware DeepSeek
    │       └─ allowlist = listPlannerWorkerContext（runtime_ready ∩ ¬circuit）
    │
    ├─ Quote ── freeze catalog version + steps + bindings + ceiling
    │
    └─ Execute / pipelines
            ├─ Lane B text：openrouter bindings by priority
            │     └─ ⚠️ region-403 → 硬編碼跨模型 DeepSeek/Kimi（違 ADR-0008）
            ├─ Official crews：多數仍 crewId 專用 pipeline
            └─ Health：provider::model::execution_region::account
```

權威描述：`plan/architecture.md`（Catalog／ProviderRegistry／SkillRunner 深模組）。

---

## 3. 關鍵程式錨點

### 3.1 沒有 user-geo 閘門

```61:77:worker/src/planner/worker-context.ts
/**
 * ...
 * Browser user country is NEVER used.
 */
export async function listPlannerWorkerContext(
  ...
  const executionRegion = opts?.execution_region?.trim() || 'worker-egress';
```

- `execution_region` 用於 **circuit health key**，不是 ISO country 服務資格。  
- Chat draft 傳入 `execution_region`：`worker/src/chats/service.ts`（約 L251–258、L1232–1250）。

### 3.2 Binding 形狀（無 geo）

```21:33:worker/src/catalog/document-types.ts
export interface CatalogProviderBinding {
  provider: string;
  provider_model_id: string;
  priority?: number;
  cost_basis_usd_per_m_prompt?: number;
  ...
  config_overrides?: Record<string, unknown>;
}
```

Schema 文件：`plan/worker-catalog.schema.md`（logical model、abilities、bindings、rate、fallback；**無** country／residency）。

### 3.3 反應式 region fallback（問題核心）

```193:281:worker/src/execute/dispatch.ts
export const LANE_B_REGION_FALLBACK_MODELS = [
  'deepseek/deepseek-v4-flash-0731',
  'moonshotai/kimi-k2.6',
] as const;
...
// Catalog may list only Gemini; if every attempt was region-blocked, try
// cross-model text fallbacks so Day-1 PDF/text crews can still finish.
```

行為摘要：

1. 先試 catalog 內 OpenRouter bindings（priority）  
2. 若錯誤訊息像 region 403 → **改打未在該 Worker logical model 宣告的模型**  
3. 計費仍走該 Worker 的 rate cards — 可能與實際模型成本／品質脫鉤  

這是「能跑完」的權宜之計，**不是** geo-aware routing。

### 3.4 Provider health ≠ geo

`worker/src/providers/health.ts`：circuit 以 `execution_region`（預設語意接近 worker egress）分鍵；註解／設計意圖明確不是 user country。

### 3.5 Assistant／附件現況

| 能力 | 現況 |
|------|------|
| Chat attachments | `asset_ids` owner／ready 檢查（`chats/service.ts`） |
| 允許 MIME（ownership） | jpeg／png／webp／md／plain — **拒 PDF／DOCX／video**（`assets/ownership.ts`） |
| IntentBrief | typed brief 存在（`planner/intent-brief.ts`）；尚無 analyzer provenance 鏈 |
| Draft pipeline | parse → enrich → `verifyCrewPlan` fail-closed（`draft-pipeline.ts`、`plan-verifier.ts`） |
| Verifier | allowlist、availability、circuit、MIME、handoff、prompt、step cap — **無 policy version／geo** |

### 3.6 Quote／Task

- My Crew Quote：`worker/src/pricing/my-crew-quote.ts` — 凍 catalog version、steps、bindings、ceiling  
- Quote service：`worker/src/quotes/service.ts` — hash execution snapshot  
- Official Task：仍多 `crewId` 分支專用 pipeline（`tasks/service.ts`）— Quote 前替換若不做 executor 遷移則不會生效  
- Queue：`worker/src/queue/message.ts`／`consumer.ts` — 無 signed policy decision  

### 3.7 Admin

- `apps/admin` Worker binding 表單：logical model／bindings／rate／abilities — **無 geo／privacy／processing region**  
- Catalog 寫入：draft→publish（ADR-0009；`plan/admin-panel.md`）

### 3.8 部署

- `wrangler.jsonc`：無 Placement／Regional Services 語意可推論 provider eligibility  

---

## 4. 既有「計畫層」geo 文件（尚未落地）

| 文件 | 定位 |
|------|------|
| `tasks/plan-worker-geo-availability.md` | 較早、較小的 P0：route-level denylist、per-request CF country、MVP fail-open |
| `plan/enhncement/geo-aware-assistant-worker-routing-plan.md` | 2026-08-04 終態藍圖（雙 gate、ACR、composition…） |
| 本目錄 `geo-aware-assistant/` | 驗證＋拆分＋推薦縮編方案 |

**今日 code 仍停在「無主動 geo＋反應式跨模型 fallback」。**

---

## 5. 現況 vs 缺口一覽

| 問題 | 今天怎麼處理 | 後果 |
|------|--------------|------|
| 某國 OpenRouter 模型 403 | 執行時才發現；Lane B 換模型 | Planner／Edit 仍可能選到不可用 Worker |
| 用戶從哪來 | 不讀／不用 | 無法 preflight |
| Provider ToS／egress | 未建模 | 無法證明「平台帳號是否允許」 |
| Fallback | 混用：同 binding 重試 + 跨模型硬編碼 | 違 ADR-0008；難 audit |
| Assistant 附件 | MIME 閘窄 | 多模態路徑未 READY |
| 全球保證 | 無矩陣 | 不得宣稱 all-location |

下一檔：[`02-target-scheme.md`](./02-target-scheme.md)。
