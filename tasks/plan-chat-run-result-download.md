# Plan: Chat Start → result → download → confetti

> **Status**: Phase 5 fixed (2026-07-30) — region fallback + durable result UI + confetti  
> **Symptom (was)**: After Start, UI **snapped back to plan/Start** instead of completed result + Download + confetti

---

## 1. Showcase vs real chat

| Showcase (`AiChatInteractiveDemo`) | Real chat (`CrewPlanCard`) |
|------------------------------------|----------------------------|
| Local phase: `crew-ready` → `processing` → `complete` | `mode`: `plan` → `running` → `done` |
| Fake timers advance workers | `createQuote` → `createTask` → poll `getTask` |
| On complete: `ai-result` + `ShowcaseConfetti` + Download | On succeeded: result panel + Download + **ShowcaseConfetti** |
| Phase stays `complete` until Replay | Failed stays **done + failed rows + Retry** (no silent plan snap) |

---

## 2. Hypotheses → verified root causes

| # | Hypothesis | Result |
|---|------------|--------|
| H1 | Poll fails / task stays queued | Fixed earlier (inline consumer) |
| H2 | Message remount loses completed state | **CONFIRMED** — fixed via message/`crewRun` cache |
| H3 | Session pull overwrites planner_result | Pull now **preserves** client `crewRun` |
| H4 | createTask ok but never succeeded + artifact | **CONFIRMED** — Gemini OpenRouter **region 403** |
| H5 | Result panel wrong condition | Secondary — never reached on fail |
| H6 | Race optimistic vs server | Secondary — inline createTask blocks then returns terminal |

### Root cause (must-fix)

1. **Provider**: `writer.mid.gemini-3.5-flash-lite` → OpenRouter 403 region block → task `failed`, no artifact.
2. **UI**: on fail/catch, `setMode('plan')` → Queued + Start → looked like snap-back.
3. **No persistence**: done/artifact only in React state; remount wiped result.
4. **Missing showcase parity**: no confetti / durable review card.

---

## 3. Fixes shipped

| Area | Change |
|------|--------|
| `execute/dispatch.ts` | Region-403 → try `LANE_B_REGION_FALLBACK_MODELS` (DeepSeek / Kimi) |
| `CrewPlanCard` | Persist task/artifact; confetti; preview; fail stays failed + Retry |
| `crewRunHelpers.ts` | Cache + `sequenceModeFromCrewRun` / reset guards |
| `chatSessions.ts` | `crewRun` on message; preserve across pull/replace |
| Tests | helpers + region-fallback unit + live OpenRouter writer (optional key) |

---

## 4. Acceptance

- Start → real step statuses → succeeded with artifact → result + Download + confetti  
- Does **not** snap back to Start on success  
- Failure shows failed workers + error + Retry  
- Refresh/pull keeps completed-with-artifact when cached  

---

## 5. Test matrix

| # | Case | Status |
|---|------|--------|
| T1–T4 | `chat-run-result-download.test.ts` | ✅ |
| Helpers / remount guards | `crewRunHelpers.test.ts` | ✅ |
| Region fallback unit | `execute.test.ts` | ✅ |
| Live OpenRouter writer | `execute.test.ts` (needs key) | ✅ |
| My Crew quote→task | `my-crew-quote-task.test.ts` | ✅ |

---

## 6. Manual

1. Hard-refresh chat (wrangler already reloaded dispatch fallback).
2. Open PDF/text My Crew plan → **Run**.
3. Expect workers to finish → **Crew result** + Download + confetti.
4. If a step fails for other reasons → failed badges + error + **Retry** (not silent Queued).

---

## 7. Diagnosis log

| When | Note |
|------|------|
| 2026-07-30 earlier | Inline queue dead; UI fake-done; Lane A PDF empty — fixed |
| 2026-07-30 17:00 | Live tasks failed on Gemini region 403; UI `setMode('plan')` = snap-back |
| 2026-07-30 17:13 | Region fallback + durable UI + confetti; tests green; live writer OK |
