# Plan：Assistant Crew 品質強化（實作任務）

> 對應規格：`docs/specs/assistant-crew-quality.md`  
> 日期：2026-08-01｜不 commit／push

## Dependency order

```
IntentBrief schema
    → GrillPolicy helpers (unknowns → question field)
    → WorkerCapabilityContext (wrap listPlannerWorkerContext)
    → PlanVerifier (schema + allowlist + handoff)
    → StepContextBuilder / WorkerInstruction
    → RecoveryPolicy (error classes + ask-before-paid)
    → ScriptedPlannerAdapter (test/MOCK only)
    → Wire chats/service + stub (remove production keyword flow)
    → UI download + asset handoff + Playwright
    → Evaluation report
```

## Tasks

| ID | Task | AC |
|----|------|----|
| T1 | `intent-brief.ts` + tests | parse/normalize IntentBrief；SessionBrief ↔ IntentBrief |
| T2 | `plan-verifier.ts` + tests | reject bad refs／orphan／injection／over-cap；accept valid PDF handoff |
| T3 | `worker-instruction.ts` + tests | per-step goal/input/output/constraints/acceptance；no full chat dump |
| T4 | `execution-errors.ts` + recovery policy tests | classify 5 classes；no silent paid |
| T5 | `scripted-planner.ts` | multilingual fixtures → same IntentBrief／plan；no wants* in adapter |
| T6 | Production isolation | stub draft from brief.goals；gate extractBrief；deprecate override |
| T7 | UI／E2E | download visible；asset_ids；optional GET /tasks；new E2E cases |
| T8 | Rubric report | three-tier readiness + scores |

## Non-goals this round

- Parallel multi-agent execution
- Live LLM quality tuning beyond fail-closed
- Changing Stripe／rate-card formulas
