# Plan: Align Assistant CrewPlanCard run UX with Showcase Studio AI

> **Status**: Plan only (2026-07-31) — research complete; no large refactor  
> **Symptom**: After Start, worker loading often has **no spinning Step chip**, and rows do not follow showcase waiting / running / done colors while `getTask` polls.  
> **Constraint**: Product remains **no-auto-run** — Edit + Start; progress UI only after Start.

---

## 0. Shared stack (already unified)

| Piece | Path | Note |
|-------|------|------|
| Sequence UI | `apps/web/src/components/showcase/ChatWorkerSequence.tsx` | Source of truth for rows, badges, chips, estimate header, Edit/Start |
| Product alias | `apps/web/src/components/run/WorkerRunSequence.tsx` | Re-exports `ChatWorkerSequence` |
| Chip + spinner | `apps/web/src/components/avatars/ShowcaseSequenceChipButton.tsx` | `status === 'running'` → `LoaderCircle` + `ref-spinning-icon` |
| Confetti | `apps/web/src/components/showcase/ShowcaseConfetti.tsx` | Used by demo + `RunResultPanel` |
| Result panel | `apps/web/src/components/run/RunResultPanel.tsx` | Real chat complete card |
| Status map | `apps/web/src/components/chat/crewRunHelpers.ts` → `mapTaskStepStatus` | TaskStep → UI |
| Showcase demo | `apps/web/src/components/showcase/AiChatInteractiveDemo.tsx` | Fake timers; header **Online · planning assistant / Studio AI** |
| Showcase page | `apps/web/src/pages/ComponentShowcasePage.tsx` | Embeds `AiChatInteractiveDemo` under “AI Chat Component” |

**CSS (showcase-components.css)** — not theme-gated for status colors (OK on app):

| Status | Badge | Row | Chip |
|--------|-------|-----|------|
| waiting | `ref-worker-waiting` (blue) | `ref-activity-worker-waiting` | `ref-chip-blue` · meta “Next” |
| running | `ref-worker-running` (orange) | `ref-activity-worker-running` | `ref-chip-yellow ref-chip-seq-running` + **spinning icon** |
| done | `ref-worker-done` (green) | `ref-activity-worker-done` | `ref-chip-green` · “Done” |
| failed | `ref-worker-failed` (red) | falls back to waiting row class | `ref-chip-red` · “Failed” |

`mode === 'plan'`: every row forced to waiting visuals + Queued badge (no spinner). Running/done colors require `mode === 'running' | 'done'` **and** per-step `worker.status`.

---

## 1. Showcase vs real matrix

| Affordance | Showcase (`AiChatInteractiveDemo` + `ChatWorkerSequence`) | Real (`CrewPlanCard` + `WorkerRunSequence`) | Match? |
|------------|-----------------------------------------------------------|---------------------------------------------|--------|
| **Spinner** | Fake timers set one step `running` → chip shows `LoaderCircle` + `ref-chip-seq-spin` | Spinner only if `worker.status === 'running'` while `mode !== 'plan'` | **Gap** — poll often leaves all steps `waiting` (see §2 P0) |
| **Row / badge colors** | Sequential waiting → running → done via timers | Same CSS classes via shared sequence | **Gap** — same root: status stuck waiting / no optimistic seed on poll ticks |
| **Per-worker credits** | Hardcoded demo `credits: 90/120/260/30` under each row | `crewPlanWorkersFromResult` **never sets `credits`** | **Gap** |
| **Header token / credit estimate** | Sum of demo credits (`500 Credits`) | `estimatedCredits={liveResult.estimated_credits ?? undefined}` | **Gap** — `crewToPlannerResult` does **not** set `estimated_credits`; header often missing until/unless planner JSON includes it |
| **Complete motion** | Timers → all `done` → phase `complete`; chip green; result card spring | Poll → `settleFromTask` → `mode='done'` + `RunResultPanel` | Partial — status→done works when poll maps correctly; no extra done spring on showcase chip (clay-only). Acceptable if statuses update |
| **Confetti** | `ShowcaseConfetti` on result message | `RunResultPanel` + `showConfetti` when artifacts load (respects reduced motion) | **OK** (already aligned) |
| **Edit + Start** | `crew-ready` → actions; Start → `processing` | `mode==='plan'` → actions; **never auto-run** (`ChatScreen` comment ~L708) | **OK** — keep |
| **Typing / Studio chrome** | “Online · planning assistant” / Studio AI header | Product chat uses Assistant shell, not this header | Out of scope (demo chrome) |

### Status mapping (`getTask` → UI)

| TaskStep.status | `mapTaskStepStatus` | UI |
|-----------------|---------------------|-----|
| `pending` (default) | `waiting` | Blue queued / Next |
| `running` | `running` | Orange + **spinner** |
| `succeeded` / `skipped` | `done` | Green |
| `failed` | `failed` | Red |

Task-level: `queued` | `running` while all steps still `pending` is common early in execution — UI must still show Step 1 as **running** (showcase + `TaskPage` already do).

---

## 2. Gaps ranked

### P0 — Progress visuals while polling (user report)

**Root cause (confirmed in code):**

1. `handleStart` / first `pollExistingTask` seed correctly use `withOptimisticFirstRunning` when no step is running/done/failed.
2. **Poll loop** (`ChatScreen` ~L478–479) always does:

   ```ts
   const nextWorkers = crewPlanWorkersFromResult(liveResult, task);
   setWorkers(nextWorkers);
   ```

   with **no** optimistic re-seed. While the server still has all steps `pending`, every 1.5s tick **wipes** Step 1 `running` → all `waiting` → **no spinner**, only pending blues, kicker can fall back to “Preparing Crew…”.

3. **`TaskPage.taskWorkers` already has the correct pattern** (if task active && no running/done/failed → force Step 1 `running`). Chat did not share that helper for poll ticks.

**Also P0-adjacent:** During `createQuote` → `createTask` network, optimistic seed is good; the regression is primarily **post-create poll**.

### P1 — Credits / estimate truthfulness

| Issue | Detail |
|-------|--------|
| Header estimate often absent | `worker/src/chats/service.ts` `crewToPlannerResult` omits `estimated_credits` |
| Per-row credits absent | Showcase shows Gem + number; product rows omit `credits` |
| Demo numbers must not leak | Do not copy `90/120/260/30` into product |
| Quote exists only after Start | `handleStart` already calls `api.createQuote` — result unused for UI estimate / line items |

### P1 — Done / complete polish (lower)

- Confetti + `RunResultPanel` already wired.
- Optional: keep optimistic seed until first real `running`/`done`/`failed` so transitions never flash “all waiting”.
- Optional: i18n chip meta (“Active” / “Next” / “Done”) — showcase EN hardcoded in `ShowcaseSequenceChipButton` (cosmetic).

### Non-gaps (do not “fix”)

- Shared `WorkerRunSequence` / CSS class names — already reused.
- No-auto-run Edit+Start — intentional; do not auto-start on `crew_plan`.
- Confetti path — already on success with artifacts.

---

## 3. Concrete file changes (align, minimal)

Prefer **helpers + CrewPlanCard poll wiring**; avoid new visual components.

### 3.1 P0 — Seed workers from task (shared with TaskPage)

**File:** `apps/web/src/components/chat/crewRunHelpers.ts`

Add something like:

```ts
/** While task is active but every step still pending, keep Step 1 as running (spinner + colors). */
export function workersFromTaskOrPlan(
  result: Extract<PlannerResult, { kind: 'crew_plan' }>,
  task: Pick<Task, 'status' | 'steps'> | null | undefined,
): ChatWorkerStep[] {
  const mapped = crewPlanWorkersFromResult(result, task);
  if (!task) return mapped;
  const active = task.status === 'queued' || task.status === 'running';
  if (!active) return mapped;
  if (mapped.some((w) => w.status === 'running' || w.status === 'done' || w.status === 'failed')) {
    return mapped;
  }
  return withOptimisticFirstRunning(mapped);
}
```

**File:** `apps/web/src/components/chat/ChatScreen.tsx` (`CrewPlanCard`)

- Replace poll-loop `crewPlanWorkersFromResult` + ad-hoc optimistic branches with `workersFromTaskOrPlan(liveResult, task)`.
- Keep `withOptimisticFirstRunning` for pre-task Start (null taskId).
- Persist `workers` from the same helper so remount cache matches UI.

**File:** `apps/web/src/pages/TaskPage.tsx`

- Replace local `taskWorkers` optimism with the shared helper (or call `workersFromTaskOrPlan` with a thin adapter) so chat ↔ tasks stay identical.

**Tests:** `crewRunHelpers.test.ts` — cases: all pending + task running → Step 1 running; one real running → no override; all succeeded → unchanged.

### 3.2 P1 — Estimated credits source

**Plan phase (before Start):**

1. Prefer `liveResult.estimated_credits` when planner/catalog eventually fills it.
2. Short-term: optional hydrate from MyCrew / catalog estimate if available in client store (no fake constants).
3. Do **not** invent showcase totals.

**After Start (quote created):**

1. On successful `createQuote`, set local state e.g. `quoteEstimate = quote.estimated_credits` and pass `estimatedCredits={quoteEstimate ?? liveResult.estimated_credits ?? undefined}`.
2. Map `quote.line_items[i].credits` → `workers[i].credits` when lengths align (same order as crew steps). Fall back: omit per-row credits rather than fake.

**Backend (optional follow-up, not required for spinner P0):**

- `crewToPlannerResult`: attach estimate from catalog / last quote snapshot if cheap and accurate.

### 3.3 P1 — Per-row credits in mapper

**File:** `crewRunHelpers.ts` / `CrewPlanCard`

- Extend `crewPlanWorkersFromResult` with optional `creditsByStep?: number[]` or merge after quote.
- `ChatWorkerSequence` already renders `worker.credits` when present — no showcase class changes needed.

### 3.4 Do not change

- `ChatWorkerSequence` / `ShowcaseSequenceChipButton` visuals (already correct when status is right).
- Auto-start behavior.
- Large move of demo chrome (“Online · planning assistant”) into product Assistant.

---

## 4. Where estimated credits should come from

| Phase | Source of truth | Forbidden |
|-------|-----------------|-----------|
| Plan (Edit+Start visible) | Planner `estimated_credits` if set; else MyCrew/catalog estimate; else hide Gem header | Showcase hardcoded `INITIAL_WORKERS` credits / `ESTIMATED_CREDITS` |
| Start → quote | `Quote.estimated_credits` (+ `max_reserved_credits` for wallet checks elsewhere) | Demo 500 |
| Per worker row | `Quote.line_items[].credits` aligned by step order (from `my-crew-quote` / pricing) | Fake 90/120/260/30 |
| After settle | Keep last quote estimate; ledger is separate | |

Note: `handleStart` already creates a quote before `createTask` — wire that response into UI; do not add a second pricing path unless estimate-before-Start is required.

---

## 5. Acceptance criteria — “each agent loading looks like showcase while task polls”

1. **No auto-run:** On `crew_plan`, UI stays `mode=plan` (Queued badges, blue rows, Edit + Start). No spinner until Start.
2. **Immediate after Start:** Step 1 chip shows spinning icon + yellow/running chip; row uses `ref-activity-worker-running`; badge “In progress” (i18n); remaining steps waiting/blue.
3. **While `getTask` returns all `pending`:** Same as (2) — **must not** regress to all-waiting / no spinner between poll ticks.
4. **When server marks step N `running`:** That row gets spinner + running colors; prior steps `done` green.
5. **When step succeeds:** Chip “Done” + green row/badge; next step becomes running (server or optimistic for next pending).
6. **Kicker:** Prefer “In progress: step N · …” over prolonged “Preparing Crew…” once Start was pressed.
7. **Complete:** All done → `RunResultPanel` + confetti (if artifacts + motion allowed); failed → failed badges + Retry, still no silent snap to plan-only without error.
8. **Credits (P1):** Header shows real quote/plan estimate when known; per-row Gem numbers match quote line items or are omitted — never demo constants.

### Manual check

1. Assistant → get `crew_plan` → confirm Edit+Start, all Queued, **no** spinner.
2. Start → within one frame, Step 1 spinning + orange row.
3. Keep DevTools Network: poll `getTask` with pending steps for >3s — Step 1 **stays** spinning (no flash to all-blue).
4. Compare side-by-side with Component Showcase → AI Chat → Start on Winter Campaign Crew.

---

## 6. Interaction with no-auto-run (Edit + Start)

| Event | UI mode | Progress visuals |
|-------|---------|------------------|
| `crew_plan` arrives | `plan` | Queued only; `showActions=true` |
| User Edit | Navigate MyCrew edit | No run |
| User Start | `running` + optimistic Step 1 | Spinner + colors + poll |
| Remount mid-run with `taskId` | Resume poll | Same seeding rules |
| Remount orphan (`running` + null `taskId`) | Back to `plan` | Start again |

Showcase mirrors this: `crew-ready` → Start → `processing`. Product must **not** call Start automatically after plan.

---

## 7. Implementation order

1. **P0** shared `workersFromTaskOrPlan` + CrewPlanCard poll + tests (+ TaskPage reuse).  
2. **P1** quote → `estimatedCredits` + optional `line_items` → row credits.  
3. Manual acceptance §5.  
4. Skip unrelated refactors (clay skin, demo header, RunResultPanel redesign).

---

## 8. Related plans

| Doc | Overlap |
|-----|---------|
| `tasks/plan-unified-worker-run-ui.md` | Shared sequence + Preparing flash (partially addressed by optimistic Start) |
| `tasks/plan-chat-run-result-download.md` | Result + confetti + no snap-back (shipped); this plan is **in-flight loading** parity |
