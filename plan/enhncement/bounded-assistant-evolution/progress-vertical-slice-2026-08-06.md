# Progress report — bounded-assistant-evolution vertical slice

> **日期**：2026-08-06（review round-1／2／3／**4** — build-crew CTA authority）  
> **約束**：未 commit／push；未觸碰 `.env`／`.dev.vars`  
> **附錄**：[`archive-decision-appendix-2026-08-06.md`](./archive-decision-appendix-2026-08-06.md)

---

## 1. Round-4 Required（build-crew CTA）

| # | 項目 | 結果 |
|---|------|------|
| 1 | `buildCrewFromChat` CTA action | **完成** — server-derived `build_crew_cta`；`turn_id=build_crew_cta:{lastUserMsgId}`；canonical `contract_hash`；elevate＋Receipt 雙寫 `run_context_json`（非僅 `brief.confirmed=true`） |
| 2 | Validator turn binding | **完成** — `validateExplicitConfirmationAction` 必收 `turn_id`；嚴比 session+turn+hash；可選 `expected_kind`；錯 turn／session／hash 拒提權 |

P0-D UI／Contract 消費 UI：**仍 partial**。

---

## 2. 本輪驗證

```bash
npx vitest run worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/chats/build-crew-cta-authority.test.ts \
  worker/src/chats/chats.test.ts \
  worker/src/planner/openrouter-planner.test.ts
```

**結果**：`Test Files  4 passed (4)` · `Tests  40 passed (40)`

Benchmark：`BENCHMARK_OK 3 fixtures; paired= INSUFFICIENT_ELIGIBLE_ROUTES`

`npx tsc --noEmit` → **exit 2** · **271** errors · 切片核心 filter **SLICE_CORE_CLEAN**

---

## 3. Production 行號

| 路徑 | 位置 |
|------|------|
| Validator + turn_id | `explicit-confirmation.ts` L121 `validateExplicitConfirmationAction` |
| `buildCrewFromChat` CTA | `chats/service.ts` L1874 `ctaTurnId`；documentAuthority elevate／issue；run_context 雙寫 |
| elevate／issue 傳 turn_id | `contract.ts` |

---

## 4. 仍 partial

UI NEEDS_REQUOTE、Contract 消費 UI、full tsc 既有紅、durable／adaptive deferred。

## 5. Approve

**條件 Approve**（含 build-crew CTA authority）。不可宣稱 UI／full tsc green。
