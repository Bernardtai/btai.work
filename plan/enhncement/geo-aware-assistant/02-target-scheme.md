# 02 — 目標方案 vs 現況（Target Scheme）

> 推薦一套**可穩定服務跨地區用戶**的架構，並與今天做法對照。  
> 原則：採原文核心決策；執行範圍先縮到「eligibility → allowlist → Quote snapshot → 同模型 fallback」。

---

## 1. 一句話

**每次請求**用 Cloudflare country 當短效訊號 → **unknown 映射 `asia_primary`**（見 `08`）→ **deterministic 雙 gate** 過濾 binding／Worker → LLM 只在 allowlist 內工作 → Quote 凍結候選順序 → runtime 只做同 logical model binding fallback → 失敗時明示 gap／`needs_requote`，**絕不**用 US relay 或靜默換模型「假裝成功」。

---

## 2. 對照表（Existing vs Proposed）

| 維度 | 現況（Existing） | 推薦（Proposed） |
|------|------------------|------------------|
| 使用者地區 | 不用 | Server 讀 `request.cf.country`；XX／空 → `unknown` → **market tier `asia_primary`**（見 `08`） |
| 政策存放 | 無 | Catalog 頂層 `policy_registry`；**binding** 掛 `service_eligibility_policy_ref` + `provider_execution_policy_ref` |
| 資格判斷 | `runtime_ready` ∩ circuit | 上列 ∩ **雙 gate AND** ∩ modality／privacy／cost |
| Planner | 全 runtime_ready allowlist | **geo-eligible** allowlist；LLM 零政策權 |
| Region 403 | 跨 logical model 硬編碼重試 | **禁止**；同模型下一 binding 或 fail／requote |
| Quote | 凍 catalog／steps／bindings | 再凍 `policy_decision_id`、eligible binding order、policy versions |
| Assistant 成本 | 平台付；固定 DeepSeek 路徑 | 維持平台付；Planner／analyzer bindings 也走 policy；ACR 可後期分離治理 |
| 永久存 country | 無 | **維持不存**；只存短效 signed decision／audit 必要欄位 |
| 全球覆蓋承諾 | 無（隱性「盡量跑」） | 明確：`all_location_guaranteed = ∅`；不可用 → gap UI |
| Cloudflare Placement | 未用於資格 | **永不**當 eligibility 或 residency 證明 |
| Admin | 編 binding／rate | 編 policy SSOT + 只讀 effective projection／coverage gap |

---

## 3. 穩定服務鏈（Stable Serving Pipeline）

```text
[1 Detection]
  request.cf.country → normalize(TW|HK|…|unknown)
  provenance: cf | missing | untrusted
       │
[2 Route / Resolve]
  load published Catalog (+ later ACR)
  for each candidate binding:
      gateA = user_country_product_policy(country, policy_ref)
      gateB = provider_account_egress_policy(account, endpoint, egress_ref)
      eligible = gateA ∧ gateB ∧ runtime_ready ∧ ¬circuit ∧ privacy ∧ cost
       │
[3 Model / Worker selection]
  Worker allowlist = workers with ≥1 eligible binding (per required modality)
  Planner / analyzer ONLY sees allowlist
  preflight replacement: may swap logical model / tier IF contract+rate OK → reprice
       │
[4 Quote]
  materialize immutable snapshot:
    steps, worker_refs, binding order, policy_decision_id, versions, ceiling
  Reserve validates snapshot still current (CAS / hash)
       │
[5 Runtime fallback]
  on provider error:
    if region_blocked or binding_down → next frozen binding SAME logical model
    if would change logical model / exceed ceiling → needs_requote (user confirm)
  Queue/Workflow: decision TTL gates FIRST submit only; poll continues on job id
       │
[6 Observability]
  metrics: gate_deny, region_403, fallback_same_model, requote, degraded_text_only
  logs: policy versions + decision id（避免長期 raw country）
       │
[7 Failure modes]
  no eligible chain → capability_gap / Grill / visible_unavailable
  unknown country → asia_primary tier（非 unrestricted；非空 global_only）— 見 08
  attachment chain incomplete → text_only_degraded + Grill（不假裝理解）
```

---

## 4. 四維位置（必須分開）

| 維度 | 問什麼 | 真相來源 | 不可推論 |
|------|--------|----------|----------|
| User service eligibility | 這次請求能否用這服務？ | 短效 CF country + product policy | Worker colo≠用戶資格 |
| Worker execution colo | CF 在哪跑 handler？ | `request.cf.colo`／Placement | ≠ provider 處理地 |
| Provider processing region | 推論在哪解密／執行？ | endpoint／契約／EU domain 等 | ZDR≠地區；一般 OR endpoint≠residency |
| Data residency | D1／R2／KV／logs 落哪？ | storage jurisdiction＋provider retention | Smart Placement≠落地 |

詳見 study：`07-study-guides/cloudflare-geo-routing.md`、`dual-gate-policy.md`。

---

## 5. 推薦的「務實終態」分層

原文把太多層一次做完。建議產品心智模型分三層：

### Layer A — P0「別排進會 403 的路」（必做）

- Catalog geo policy（可先 denylist／allowlist 掛 binding 或由 route 繼承）  
- `listPlannerWorkerContext`／My Crew validate／Quote／Task submit 共用 resolver  
- 移除跨模型 region fallback  
- Shadow → enforce flag  
- Telemetry  

### Layer B — P1「可證明、可审计」

- 雙 gate 分離（product vs account／egress）  
- 短效 signed decision + Queue submit gate  
- OpenRouter 硬限制：`order`／`allow_fallbacks`／`data_collection`／`zdr` 進 snapshot  
- Admin effective policy preview + publish blockers  

### Layer C — P2「Assistant／Composition 產品化」（可另開計畫）

- ACR、analyzer fan-out、URL adapter、CompositionEngine、Auto Router  
- Official per-Crew snapshot migration  
- All-location proof（目前預期長期為空或極小集合）  

---

## 6. 與原文推薦架構的對應

| 原文 8 點（執行摘要） | 本方案態度 |
|----------------------|------------|
| policy_registry；binding SSOT | **採納**（P0 可簡化形狀，方向不變） |
| 雙 gate | **採納**（P0 可先實作 gate A + stub／手動 gate B） |
| 短效 signed decision | **採納為 P1** |
| ACR | **P2**；P0 不阻塞 |
| `resolveExecutablePlan` + CompositionEngine | **方向對**；P0 先在既有 verifier／quote 接 allowlist |
| preflight vs runtime fallback | **立即採納**（與 ADR-0008 一致） |
| Catalog+ACR revision rollback | **待 Owner 裁決 coupling** |
| capability READY／all_location 空 | **採納為產品誠實原則** |

---

## 7. 成功標準（穩定性）

跨地區「穩定」≠「每個國家同一模型」；而是：

1. **可預期**：同 country＋同 catalog version → 同 allowlist（deterministic）  
2. **可失敗**：沒有合法鏈時，在 Grill／Quote **前**說清楚，不中段默默換模型  
3. **可计費**：Capture ≤ ceiling；換 logical model 必 requote  
4. **可审计**：policy version + decision id；無長期 raw geo profile  
5. **可回滾**：flag shadow／off；不恢復跨模型 403 fallback  

下一檔：[`03-model-geo-matrix.md`](./03-model-geo-matrix.md)。
