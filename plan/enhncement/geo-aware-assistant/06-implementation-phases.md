# 06 — 實作分期（精簡可執行版）

> 原文 Phase 0–7 任務極全；本檔給 **Owner 可排程的縮編切片**。  
> 詳細 task 清單仍見原文 §12；此處標「先做／後做／另開計畫」。  
> **✅ Unknown 策略**：已鎖定 [`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md)（`asia_default_capability_closed`）。P0.1／P0.2 改為「寫入 ADR＋舊檔 redirect」，不再開放二選一。

**狀態**：Phase 1 核心已落地（2026-08-04）；見 `worker/src/geo/`、ADR-0015、`09-phase1-test-report.md`。P2+ 項目仍延後。

---

## 0. 總原則

1. **垂直切片**：每個 phase 結束都要有可測的 TW／HK／unknown→`asia_primary`（或 mock）行為。  
2. **先修旁路**：region-403 跨 logical-model fallback **不受** geo feature flag 回滾保護 — 移除後不得以 rollback 恢復。  
3. **Contract first**：schema／OpenAPI／Proposed ADR 先於大量 runtime。  
4. **Shadow → enforce**：`GEO_ROUTING_MODE=off|shadow|enforce`。  
5. **不新增 official Crew**；不碰付費 probe 除非 Owner 批准。  
6. **Fail 政策**：缺訊號用 Asia-default；Quote 後 Capability-closed（見 `08`）。

---

## Phase P0 — 決策對齊（約 1 週，文件＋契約）

| Task | 內容 | Done when |
|------|------|-----------|
| P0.1 | Proposed ADR-0015：四維、雙 gate、no-relay、Quote 前後 fallback、**寫入已裁決的 `asia_default_capability_closed`** | 人類 accept／revise |
| P0.2 | 舊檔 redirect：`tasks/plan-worker-geo-availability.md` 頂部指向 `08`（SSOT） | 舊檔標 superseded |
| P0.3 | Catalog schema 草案：`policy_registry` + binding policy refs + **`asia_primary` tier**（可先 denylist） | schema MD + types 草案 PR（仍可先不 merge 執行） |
| P0.4 | 鎖定 P0 非目標：不做 ACR UI、CompositionEngine、URL adapter、all-official matrix、不以 global_only 為 unknown 唯一出口 | 寫進 ADR |

---

## Phase P1 — Deterministic geo allowlist（最小縱切）

| Task | 內容 | 主要錨點 |
|------|------|----------|
| P1.1 | `geo-policy` compiler：country normalize + allow／deny + **unknown→`asia_primary`** | `worker/src/catalog/` |
| P1.2 | `listPlannerWorkerContext` 接 country | `planner/worker-context.ts`、`chats/service.ts` |
| P1.3 | My Crew validate／Quote 接同一 resolver | `crews/*`、`pricing/my-crew-quote.ts` |
| P1.4 | Seed：對已知 region-blocked 模型掛 denylist／policy（例 Gemini 相關 binding） | catalog seed |
| P1.5 | 測試：mock TW vs blocked country allowlist 長度 | vitest |
| P1.6 | Flag shadow：只記差異，不改變 consumer 行為；再 enforce | env flag |

**Checkpoint**：Planner 不再排出明顯 geo-blocked Worker；LLM 仍零政策權。

---

## Phase P2 — 修 runtime 與 ADR-0008

| Task | 內容 |
|------|------|
| P2.1 | 移除／收斂 `LANE_B_REGION_FALLBACK_MODELS` 跨模型重試 |
| P2.2 | 同 logical model binding 順序 fallback 保留；全失敗 → 明確錯誤 |
| P2.3 | Quote snapshot 記錄 frozen binding order（若尚未） |
| P2.4 | 回歸：Day-1 PDF／text crews 在封鎖國的行為改為 gap／requote，而非靜默換模型 |

**Checkpoint**：production 路徑無跨 logical-model region fallback。

---

## Phase P3 — Decision TTL、OpenRouter 硬限制、Observability

| Task | 內容 |
|------|------|
| P3.1 | 短效 signed `policy_decision_id`（或等價 HMAC）+ submit gate |
| P3.2 | Queue message 攜帶 decision；過期阻擋 **首次** submit |
| P3.3 | OpenRouter request：顯式 `order`／`allow_fallbacks`／privacy 欄位與 snapshot 一致 |
| P3.4 | Metrics：`gate_deny`、`region_403`、`fallback_same_model`、`requote` |
| P3.5 | 雙 gate 的 gate B（account／egress）從手動核准表開始，再自動化 |

---

## Phase P4 — Admin 與 publish gate

| Task | 內容 |
|------|------|
| P4.1 | Admin：policy 編輯 + Worker effective eligible 只讀投影 |
| P4.2 | Publish blockers：缺 policy／過期 evidence |
| P4.3 | Coverage gap 顯示（不作 all-location 宣稱） |

對齊：`plan/admin-panel.md` draft→publish 唯一寫入 seam。

---

## Phase P5 — Assistant 穩定強化（可與 P3 並行）

| Task | 內容 |
|------|------|
| P5.1 | Planner bindings 自身 geo／health |
| P5.2 | Degraded／gap i18n 文案 |
| P5.3 | （可選）輕量 AssistantRoutePolicy config — 仍非完整 ACR |
| P5.4 | 附件鏈：先擴 ownership MIME **或** 維持拒並明示；analyzer 另開 |

---

## Phase P6+ — 另開計畫（不要塞進 geo P0）

| 主題 | 為何分開 |
|------|----------|
| 完整 ACR + Admin「Assistant 路由」區 | 治理面大；依賴平台預算模型 |
| CrewCompositionEngine／SolidityScore | 重構 Official／My／Assistant 三路；需 per-Crew 遷移證據 |
| Auto Router Beta | 僅限 Assistant text；需封閉 pool＋probe |
| URL→text／SSRF／Firecrawl | 安全專案 |
| Official 12 Crew × 國家 matrix | 在 `all_location_guaranteed=∅` 下屬長期覆蓋工程 |
| Catalog+ACR same-bundle rollback | coupling 未裁決 |
| ADR-0013 durable × decision TTL 全量 | 先 pilot 路徑證明 |

原文 §12 Phase 2–7 對應大多落在此區。

---

## Rollout 旗標（建議最小集）

| Flag | 值 | 含義 |
|------|-----|------|
| `GEO_ROUTING_MODE` | off／shadow／enforce | allowlist 是否影響生產決策 |
| `OPENROUTER_CONTRACT_ROUTING` | off／on | 是否送硬限制 provider preferences |
| （延後）`ASSISTANT_ACR_MODE` 等 | — | 見原文 §16；P0 不需要 |

Shadow：**不**得額外打付費模型；只對同一 intent 比較 old vs new allowlist。

---

## 依賴與順序圖

```text
P0 ADR/schema
   → P1 allowlist（shadow→enforce）
   → P2 移除跨模型 fallback   ← 可與 P1 末期重疊，但 enforce 前必須完成
   → P3 decision + OR contract + metrics
   → P4 Admin
   → P5 Assistant UX
   → P6+ 獨立 RFC
```

---

## 測試最小集（P1–P2）

- country normalize：`TW`／`HK`／`XX`／空／小寫  
- denylist binding 不出現在 Planner context  
- My Crew PATCH 含被擋 `worker_ref` → 穩定錯誤碼  
- Quote hash 含 policy／binding order（P2／P3）  
- region 403 **不會**呼叫 `LANE_B_REGION_FALLBACK_MODELS`  
- consumer 回應無 model／provider 字串洩漏  
- Assistant turn 零 wallet 寫入  

完整矩陣見原文 §13（實作後期再啟用相關列）。
