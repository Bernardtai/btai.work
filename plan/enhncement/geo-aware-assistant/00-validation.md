# 00 — 原文驗證：是否有效？

> 驗證對象：`plan/enhncement/geo-aware-assistant-worker-routing-plan.md`（2026-08-04）  
> 對照：`CONTEXT.md`、`docs/adr/0008`、`tasks/plan-worker-geo-availability.md`、實際 `worker/` code  
> **✅ 2026-08-04 更新**：unknown／fail-open vs fail-closed 已由 [`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md) 裁決為 **`asia_default_capability_closed`**。下文 §5.1 以該檔為準。

---

## 1. 總裁決

**部分有效（partially valid）**。

- **架構核心健全**：四維位置、雙 gate、deterministic policy、LLM 不裁決政策、binding SSOT、Quote 前後 fallback 界線、禁止 US relay、誠實 capability truth table — 這些與 repo 不變式相容，且補上真實缺口。
- **不可整份照單全收**：單檔約 2500+ 行把 geo 閘門、Assistant 多模態、Crew composition engine、ACR Admin、Auto Router、URL SSRF、durable TTL、all-official matrix 綁成一個「必須一起做」的巨石；與 `CONTEXT.md` 目前 Catalog／Admin 優先 sprint 衝突。
- **部分主張是時點／投機證據**：OpenRouter model／endpoint／pricing／privacy 以 2026-08-04 為準；`all_location_guaranteed = ∅` 是誠實稽核，不是可立即產品化的覆蓋承諾。

---

## 2. 已用 code 核對的主張（Solid）

| 原文主張 | 驗證結果 | 錨點 |
|----------|----------|------|
| Planner allowlist 未帶 user country；註解寫 Browser country NEVER used | ✅ 正確 | `worker/src/planner/worker-context.ts`（約 L61–77） |
| Planner 固定 OpenRouter DeepSeek → Runware | ✅ 正確 | `worker/src/planner/openrouter-planner.ts`（約 L281–299）；`CONTEXT.md` Chats／Assistant |
| Provider health 以 execution_region／account／model keyed，非 user country | ✅ 正確 | `worker/src/providers/health.ts` |
| Binding 無 geo／privacy／processing region 欄位 | ✅ 正確 | `worker/src/catalog/document-types.ts` `CatalogProviderBinding` |
| Chat ownership MIME 拒 PDF／DOCX／video | ✅ 正確 | `worker/src/assets/ownership.ts` `ALLOWED_TASK_MIMES` |
| Lane B region-403 跨 logical model fallback | ✅ 正確且違 ADR-0008 | `worker/src/execute/dispatch.ts` `LANE_B_REGION_FALLBACK_MODELS`（DeepSeek／Kimi） |
| 程式庫尚無 production geo 閘門 | ✅ 正確 | 無 `request.cf.country` 用於 eligibility；見舊計畫 `tasks/plan-worker-geo-availability.md` |
| ADR-0008：fallback = 同 logical model 不同 provider | ✅ 決策存在 | `docs/adr/0008-multi-provider-routing-credit-rate-cards.md` |
| 無 silent paid recovery／replan 需新 Quote | ✅ 對齊 | `CONTEXT.md`；`worker/src/tasks/replan-remaining.ts` |

---

## 3. 健全但尚未實作的設計（Sound design, not yet in code）

這些是**好的目標架構**，不是現況：

1. **四維正交**：user eligibility ≠ Worker colo ≠ provider processing region ≠ data residency  
2. **雙 gate AND**：product country policy × provider account／egress evidence  
3. **短效 signed `policy_decision_id`**：不永久存 country；TTL 只綁首次 submit  
4. **ACR 與 `model_routes` 分離**：Assistant 平台成本不污染 Worker Quote SSOT  
5. **統一 `resolveExecutablePlan()`**：Official／My／Assistant／replan 同一 materialization seam  
6. **Capability truth ≠ `executable:true`**：READY 需 adapter＋contract＋rate＋tests＋交付證據  

---

## 4. 缺口、投機與過度設計

### 4.1 真實缺口（應做）

- 無 catalog geo policy → Planner 可能排出 geo-blocked Worker → Quote 過、Task 中段 403  
- Runtime 用跨模型 fallback「補洞」→ 違反 ADR-0008、計價／品質不透明  
- OpenRouter request 未鎖 `order`／`allow_fallbacks`／`data_collection`／`zdr`（原文主張；client 需再對 `worker/src/providers/text/openrouter*` 確認細節）  
- Queue／Task continuation 無 policy revision／expiry 閘（與 ADR-0013 durable path 相關時更重要）

### 4.2 投機／時點證據（勿當永久真相）

- 具體 model family 矩陣（Gemini／Luna／MiniMax／Voxtral／Qwen…）— 需定期 probe＋expiry  
- EU Sovereign／`eu.openrouter.ai` — Enterprise 合約，未必是 MVP 路徑  
- 「目前只有純文字 Assistant 可靠降級」— 與 ownership MIME 現況一致，但「多模態 analyzer 就緒」需獨立驗收，不能跟 geo P0 綁死

### 4.3 過度／可延後

| 項目 | 為何延後 |
|------|----------|
| 完整 `CrewCompositionEngine`＋SolidityScore | 現有 `draft-pipeline`＋`plan-verifier` 已有 fail-closed 骨架；先接 geo allowlist 即可 |
| Auto Router Beta | 原文已限 Assistant text；仍增加治理複雜度，P0 不必要 |
| URL→text／Firecrawl／SSRF 完整鏈 | `CONTEXT` 未列為 Assistant MVP 必達；應獨立 security 計畫 |
| All-official region matrix（12 Crew × 國家全集） | 在 `all_location_guaranteed=∅` 下，先做「不可用時可見失敗」優於假覆蓋 |
| Catalog+ACR same-bundle rollback | 原文自承 coupling 未裁決；勿宣稱 full rollback |

---

## 5. 內部矛盾與外部衝突

### 5.1 與舊 geo 計畫（✅ 已裁決）

| 議題 | `tasks/plan-worker-geo-availability.md` | 原文（2026-08-04） | **裁決（見 `08`）** |
|------|------------------------------------------|-------------------|---------------------|
| 缺／unknown country | MVP **fail-open** | **fail-closed**；僅 `isGlobalOnlyEligible` | **`asia_default_capability_closed`**：unknown → market tier `asia_primary`；Quote 後仍 capability／logical-model **fail-closed**。不採純 fail-open，亦不採 P0 唯一 global_only |
| Policy 掛點 | `model_routes[].geo_policy`＋可選 Worker override | 頂層 `policy_registry`＋**binding** refs；Worker 只能加嚴 | **採原文方向**（更不易 drift），但 P0 schema 可先做 route-level denylist 投影到 bindings |
| 複雜度 | denylist-first、S/M tasks | 雙 gate＋signed decision＋ACR＋composition | **P0 用舊計畫節奏**；架構原則採原文＋`08` 預設檔 |

### 5.2 與 CONTEXT／ADR

| 項目 | 衝突程度 | 說明 |
|------|----------|------|
| Role-forward／不露 model ID | 無衝突 | 對齊 |
| Assistant 平台成本 | 無衝突 | ACR 分離是加分 |
| ADR-0008 fallback | 目標對齊；code 衝突 | 必須先修 dispatch |
| MVP 開發順序 Catalog／Admin 優先 | **範圍衝突** | 全文 Phase 0–7 若串行會拖垮 sprint；須垂直切片＋砍 scope |
| ADR-0013 pilot-only | 潛在過度 | durable TTL 設計好，但勿擴到非 pilot Crew |
| 禁止第 13 official | 無衝突 | 原文明確不新增 |

### 5.3 原文內部張力

- 一方面誠實說 `all_location_guaranteed=∅`、Assistant 只能 text 可靠降級；另一方面大量 Phase 把多模態／URL／Auto／all-official matrix 寫進同一 rollout — **敘事上正確「終態」，執行上應拆成多份計畫**。  
- ACR rollback「推薦 baseline、不得宣稱 full」與「immutable revision bundle」並陳 — 需 Owner 明確選 coupling 模式後才能進 Phase 7.2。

---

## 6. 什麼該保留、什麼該改寫

### 保留為決策原則（建議寫入 Proposed ADR-0015）

1. 四維位置不可混談  
2. 雙 gate AND；CF country ≠ provider 合法證明  
3. Deterministic allowlist；LLM 零政策權  
4. Binding 級 policy SSOT；Admin 只顯示 projection  
5. Quote 前可替換重計價；Quote 後僅同 logical model binding  
6. 禁止 US relay／VPN 規避  
7. 無 silent paid recovery  
8. Capability READY 需證據，不可用 `executable:true` 外推  
9. **Unknown → `asia_primary`（`asia_default_capability_closed`）** — 見 `08`  

### 應改寫／拆出的部分

1. **P0 最小切片**獨立成「geo eligibility for Planner／Quote／Task」— 見 `06-implementation-phases.md`  
2. Assistant 多模態／URL／ACR Admin → `assistant-multimodal` 或 ACR 專案計畫  
3. CompositionEngine 大重構 → 在 Official executor 遷移有證據後再做  
4. 與 `tasks/plan-worker-geo-availability.md` 合併決策表，避免兩份 SSOT  

---

## 7. 一句話給 Owner

> 原文是**高品質終態藍圖**，核心 geo／policy 原則建議採納；但作為「下一個實作規格」必須**縮成 P0 垂直切片**，並先修 ADR-0008 違規的 region 跨模型 fallback，否則再完善的 policy registry 也會被 runtime 旁路。  
> **Unknown 策略**：已鎖定 [`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md) — Asia-default 服務可用性 × Capability-closed 計費完整性。
