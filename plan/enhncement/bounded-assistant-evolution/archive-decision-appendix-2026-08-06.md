# Archive / Decision Appendix — Bounded Assistant Evolution

> **日期**：2026-08-06  
> **目的**：在非 git workspace 中保留關鍵 deferred invariants、governance、rollback、metrics、acceptance，避免只指向「git history」。  
> **狀態**：文件／決策附錄 — **不是**已實作證明。下列「目標／deferred」≠ production 已交付。

---

## A. 產品定位（不變）

- **Bounded Configuration Evolution**：記錄 → 歸因 → replay → 評估 → 人工核准 → shadow／canary → promotion／rollback
- **不是** unrestricted self-modification、不是 AReaL online RL、不是自動改 provider weights
- **不改變**：Credits 帳本、Official Crew Launch Standard、ADR-0008 同 logical-model fallback、**ADR-0013 pilot-only**、ADR-0015 geo、Role-forward UI

---

## B. Hard invariants（永遠不可被 reward 覆蓋）

- Privacy／auth／tenant isolation
- Billing：Quote→Reserve→Capture／Release；Capture≤ceiling
- Geo eligibility；Quote 後禁止跨 logical-model silent swap
- `runtime_ready` **與** dependency health **分離**；hard dependency unbound／unknown → Quote fail closed
- Artifact MIME／handoff closed vocabulary
- Lane A stub／degraded ≠ success／Capture
- Role-forward；Assistant 平台付費；付費 recovery 必須新 Quote
- Attachment evidence 永遠 untrusted，不可升為 control
- Legacy SessionBrief projection **不得**洗白成 user/control；無驗證 provenance → inferred/hint；requirement ConfirmationReceipt 僅在 **server-derived ExplicitConfirmationAction**（validated confirm choice／`isCrewConfirmText`／build-crew CTA）綁定 session+turn+contract_hash 後
- **禁止**以 planner `turnBrief.confirmed` 或 persisted `brief.confirmed` 作為 user authority
- Paired／route eligibility：required geo/runtime/dependency 必須 evidence `=== true`；unknown ≠ fail-open
- Planner budget：對最終 `StructuredCompleteInput`（system／messages／schema／repair）計量，同一 object 送 provider
- Experience：**不可**同時宣稱 append-only durable **又**允許靜默遺失

---

## C. Selector 語意（目標 vs deferred）

| Preference | 目標政策 | 實作狀態 |
|------------|----------|----------|
| quality floor 後 lowest cost | 品質約束下最低預期 Credits | **selector enforce deferred** |
| `highest_quality` | 不可全部 cost-first | **deferred** |
| `fast` / latency | 延遲偏好欄位 | **deferred** |
| Paired evidence／replay | **必須早於** adaptive selector | offline paired contract 有；adaptive **deferred** |

Production exploration／付費 provider shadow：**禁止**於本切片。

---

## D. Evolution governance（deferred 目標）

目標閉環（**未建完整 control plane**）：

1. Experience trajectory（refs／hash／typed facts；不複製 raw chat／附件全文）
2. Failure taxonomy＋incident fixture
3. Immutable candidate → evaluated → approved → shadow → canary → active → retired
4. Rollback = 切 active pointer／flag；不刪歷史；in-flight Task／ADR-0013 Workflow 不中途換版

**本切片**：最小 trajectory envelope（in-memory idempotent）— **非** durable Queue／D1 event bus。

---

## E. Metrics（promotion 用；多數未接 production）

- `first_pass_success_rate`、`artifact_quality_pass_rate`、`user_acceptance_rate`
- `cost_per_accepted_task`、`planner_cost_per_accepted_task`、`grill_turns_to_confirm`
- Hard invariant regression **必須 0**
- Intent-to-treat：eligible requests 全進分母（含 capability gap／quote abandon）

---

## F. Geo Owner decision blocker

| 來源 | 行為 |
|------|------|
| Single Worker | deny＋suggestions，禁止 Quote（已落地） |
| Official／My Crew | 現行 enforce 下仍可能 **pre-quote auto-remap** |
| CONTEXT／產品矩陣 | 偏向 suggestions＋user requote |

**Owner 裁決前不擅自改 ADR-0015／CONTEXT。**

---

## G. ADR-0013

Workflow durability **僅** `official.photo-restyle-size-pack` pilot。禁止擴 `DURABLE_GENERATION_CREW_IDS` 而無 finished per-stage pilot。

---

## H. Acceptance checklist（進入下一階段）

**可開始：**

1. UI 三語 `NEEDS_REQUOTE`（後端 envelope 已備）— **仍 partial**
2. Chat 雙寫 Contract 的消費／顯示
3. Hard-mux live health probe 在 production Env 的可觀測性

**禁止宣稱／禁止開做：**

- 完整 Phase 1–6 Evolution Control Plane
- Durable experience event delivery
- Adaptive selector／canary／online RL
- 個人化 preference memory 已上線
- 偽造 paired quality／不足 eligible routes 的假比較
