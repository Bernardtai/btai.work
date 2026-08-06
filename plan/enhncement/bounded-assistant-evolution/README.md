# Assistant／Crew 受控演進 — 精簡計畫（與實作對齊）

> **狀態**：Vertical slice + review fixes（2026-08-06）— **非**完整 Evolution Control Plane  
> **進度報告**：[`progress-vertical-slice-2026-08-06.md`](./progress-vertical-slice-2026-08-06.md)  
> **決策附錄**（deferred invariants／governance）：[`archive-decision-appendix-2026-08-06.md`](./archive-decision-appendix-2026-08-06.md)  
> **不改變**：Credits、Official Crew Launch Standard、ADR-0008、**ADR-0013 pilot-only**、ADR-0015、Role-forward  

---

## 0. 一句話

先修好正確性與契約，再談經驗累積。本切片：**Phase 0 + Task Contract Lite（document_proposal）+ provenance／ConfirmationReceipt + offline benchmark／budget／paired eval + 最小 trajectory**。完整 Phase 1–6 **deferred**（見附錄）。

---

## 1. 硬不變式（摘要）

詳見附錄 §B。重點：hard dependency unknown／unhealthy → Quote fail closed；attachment 不可升 control；trajectory **非** durable；ADR-0013 **僅** photo-restyle pilot。

---

## 2. 本切片狀態（與 production 接線一致）

| 區塊 | 狀態 | Production 接線 |
|------|------|----------------|
| P0-A Lane A runtime_status | **完成** | `dispatch.ts` |
| P0-B Artifact MIME | **完成** | `artifact-bus.ts` |
| P0-C Single Worker geo | **完成** | `quotes/service.ts` |
| P0-D NEEDS_REQUOTE | **部分** | Task／API 契約完成；**UI 三語未做** |
| P0-E hard dependency Quote | **完成** | `quotes/routes`＋`chats/routes` 傳 `videoProcessEnv`；unknown／unhealthy fail closed；Snow **非** hard |
| Task Contract Lite + Receipt | **完成（契約）／部分（消費）** | ExplicitConfirmationAction（validated choice／confirm text／**`buildCrewFromChat`→`build_crew_cta`**）；validator 嚴比 session+**turn_id**+hash+kind；無 action 不提權；`run_context_json` 雙寫 Receipt；消費 UI **deferred** |
| Authority boundary | **完成** | validator＋`fact()`；legacy inferred/hint；**不**信任 planner/persisted `confirmed`；CTA 非僅設 `brief.confirmed` |
| document_proposal budget | **完成** | 先建最終 `StructuredCompleteInput`，對同一 object 計量後再 `completeStructured`；clear path 0 LLM |
| Paired eval | **完成** | 無預設分數；require_* 需 `=== true`；unknown→`ELIGIBILITY_EVIDENCE_MISSING`；fixture provenance unset |
| Trajectory | **完成（非 durable）** | in-memory idempotent only |
| Adaptive selector／`fast`／`highest_quality` | **deferred** | 見附錄 §C |

---

## 3. Go／No-go

**Go：** UI NEEDS_REQUOTE；Contract 消費顯示；hard-mux health 觀測。  
**No-go：** durable experience bus；adaptive selector／canary；擴 ADR-0013；宣稱個人化已上線。

---

## 4. 驗證命令

```bash
npx vitest run worker/src/execute/execute.test.ts \
  worker/src/execute/artifact-bus.test.ts \
  worker/src/tasks/needs-requote.contract.test.ts \
  worker/src/crew-lifecycle/dependency-quote-gate.test.ts \
  worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/geo/geo-policy.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/quotes/production-path-wiring.test.ts

npx tsx scripts/document-proposal-benchmark.mts
npx tsc --noEmit
# 預期：exit 2（既有 @types/node 等噪音）；切片核心檔應無新增錯誤 — 見 progress §2.3
```

