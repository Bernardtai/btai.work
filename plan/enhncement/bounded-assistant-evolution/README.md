# Assistant／Crew 受控演進 — 精簡計畫（與實作對齊）

> **狀態**：Vertical slice **DONE**＋ production **DEPLOYED**（2026-08-07）— **非**完整 Evolution Control Plane／Adaptive Evolution  
> **進度報告**：[`progress-vertical-slice-2026-08-06.md`](./progress-vertical-slice-2026-08-06.md)（§15–18 gate／B9／D3／deploy／next steps）  
> **Production 驗收清單**：[`production-acceptance-checklist-2026-08-07.md`](./production-acceptance-checklist-2026-08-07.md)（F4 **GO** · F6 deploy **PASS**）  
> **Production deploy／gate 計畫**：[`production-deploy-plan-2026-08-07.md`](./production-deploy-plan-2026-08-07.md)（**DEPLOYED** — API `f77439a0-…` · Pages `92954686-…`）  
> **決策附錄**（deferred invariants／governance）：[`archive-decision-appendix-2026-08-06.md`](./archive-decision-appendix-2026-08-06.md)  
> **Cloudflare Computer**：[`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md) — **Watch only**（grilled 2026-08-07；**不** Adopt／**不**排程 spike）  
> **Kimi Swarm 模式**：[`research-kimi-swarm-patterns-2026-08-08.md`](./research-kimi-swarm-patterns-2026-08-08.md) — **可抄** Role-forward 專員列／`k/N`／Quote 內有限並行／補註→hint 或 requote；**不抄**開端 swarm／model chips／Computer shell  
> **Provider key／queue 可靠性（FINAL）**：[`research-provider-key-queue-reliability-2026-08-08.md`](./research-provider-key-queue-reliability-2026-08-08.md) — 單平台 OpenRouter／Runware key＋**DO fairness gate**＋ceiling 內重試＋排隊 UX；**不**擴 ADR-0013 allowlist、**不**多帳號刷限  
> **最終增強路線圖（2026-08-08 · provider-queue FINAL）**：[`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) — 順暢／跨區建 Crew／請求保真／降失敗（P0–P4）；**§2.1 Kimi**；**§4.1 Provider fairness**（P0-I／P1-G／P3-H）  
> **Final plan v2／五支柱（2026-08-10 · 最終規劃 SSOT）**：[`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md) — OCR／Grill／Plan crew／Verify／Credits+geo；**無 Ovis VPS now**；Hybrid＋bake-off later；映射 roadmap P0–P4  
> **OvisOCR2／附件 OCR（review only）**：[`research-ovisocr2-attachment-understanding-2026-08-10.md`](./research-ovisocr2-attachment-understanding-2026-08-10.md) — **不**預設新 VPS；Hybrid＝toMarkdown＋OpenRouter vision escalate；自託管僅後備  
> **OvisOCR2 準確度 × 成本誠實對照**：[`research-ovisocr2-accuracy-cost-compare-2026-08-10.md`](./research-ovisocr2-accuracy-cost-compare-2026-08-10.md) — 澄清「先別買 VPS ≠ existing 準確度雙贏」；低量 API 通常較便宜、高量 GPU 可能勝；掃描／表／zh **需 bake-off**  

> **不改變**：Credits、Official Crew Launch Standard、ADR-0008、**ADR-0013 pilot-only**、ADR-0015、Role-forward、Kimi／Computer 拒絕執行面  
> **Human follow-ups（仍 open）**：`admin.btai.work` DNS · 正式 ToS／Privacy · GAP-05 輪換時機 · Google OAuth redirect 確認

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
| P0-D NEEDS_REQUOTE | **完成（Round-6 驗證）** | `buildNeedsRequoteView` 僅依 `error_code`／`needs_requote`／`failure_kind`；TaskPage＋Chat recovery 已接；無 silent retry／swap |
| P0-E hard dependency Quote | **完成** | `quotes/routes`＋`chats/routes` 傳 `videoProcessEnv`；unknown／unhealthy fail closed；Snow **非** hard |
| Task Contract Lite + Receipt | **完成（Round-8 驗證）** | safe projection 保留；**production Chat 不再渲染** `UnderstandingConfirmationCard`；唯一建 Crew = server `build_crew_cta` → POST `build-crew`（`withIdempotency`）；planner unavailable **永不** emit `build_crew_cta` |
| Authority boundary | **完成** | message path **不** auto-draft；`applyChoiceToBrief(confirm)` 不 elevates `brief.confirmed`；Receipt 僅 `build_crew_cta` action |
| document_proposal budget | **完成** | 先建最終 `StructuredCompleteInput`，對同一 object 計量後再 `completeStructured`；clear path 0 LLM |
| Paired eval | **完成** | 無預設分數；require_* 需 `=== true`；unknown→`ELIGIBILITY_EVIDENCE_MISSING`；fixture provenance unset |
| Trajectory | **完成（非 durable）** | in-memory idempotent only |
| Adaptive selector／`fast`／`highest_quality` | **deferred** | 見附錄 §C |

---

## 3. Go／No-go

**已完成（2026-08-07）：** vertical slice P0 · B9 live 三語 · D3 DI Start→Capture · lifecycle 12/12 · tools eval 9/9 · Security PASS（有條件）· **consumer production deploy**（見 progress §17）。

**仍 open（human／ops，不阻塞已上線 consumer）：** `admin.btai.work` DNS · 正式 ToS／Privacy · GAP-05 輪換時機 · Google OAuth redirect 人工確認。詳見 progress §18。

**No-go：** durable experience bus；adaptive selector／canary；擴 ADR-0013；宣稱 Adaptive Evolution／個人化已上線；**接 Cloudflare Computer 進 Worker／Crew／Credits／Assistant**（見 Computer grilled decision）。

**Cloudflare Computer（已 grill 關閉）：** **Watch only** — 不 Adopt、**不**排程 spike、不進本切片工程。Revisit 僅當 research 文首 **Z1–Z5 全滿**；細節與 kill criteria 見 [`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md)。

可選下一個最小工程切片：依 **五支柱最終計畫** [`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md) §6（2 週焦點）＋路線圖 **P0** — 見 [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) §7／§4.1／**§12 Final plan v2**；不改 geo policy（§F 待 Owner）、**不做 Ovis VPS**、不做 adaptive selector、不做 Computer、不做 Kimi 開端 swarm、**不做**多 key 刷限／ADR-0013 擴張（Fairness Gate 主實作在 **P3-H**）。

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

