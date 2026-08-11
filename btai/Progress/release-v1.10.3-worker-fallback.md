# Release v1.10.3 — Worker cross-provider fallback

Date: 2026-08-12
Trigger: User reported chat_14b956432bd143b6 first-round fail (OpenRouter overload).

## Root cause (prod D1 verified)
Planner already has openrouter→runware fallback (works). Worker Lane B execution only
failed over between OpenRouter bindings — a single-OpenRouter-binding researcher worker
(`researcher.junior.deepseek-v4-flash`) had no cross-provider fallback, hit 90s
LLM_STEP_TIMEOUT → STEP_TIMEOUT → task failed.

## Shipped (v1.10.3)
- dispatch.ts: `crossProviderFallbackBindings()` + `isSameLogicalModel()` gate
  (ADR-0008/0015 preserved — never cross logical model). Candidate chain =
  [openrouter..] + [runware/siliconflow..]. Single-OR-binding worker fails over to runware
  on OpenRouter failure.
- timeouts.ts: LLM_PROVIDER_TIMEOUT_MS = 35s; runLaneB provider calls wrapped with
  withTimeout → slow provider fails over quickly instead of burning full 90s wall.
- test: prove single-OR-binding worker falls back to runware on OpenRouter 503.
- execute+tasks suites: 85 passed.

## NOT shipped (reverted)
jcode's STEP_TIMEOUT auto-retry (service.ts, work item 2) was REVERTED before deploy:
1. Variable collision — top-level `let retryBudget` (L1208) collided with existing
   `const retryBudget` (L1350) in same scope → esbuild `Cannot assign to constant`
   → release.sh deploy failed. vitest didn't catch (timeout-retry path not exercised).
2. Credit-reentry risk — nested recursive `runBody()` after timeout would re-enter
   crew runner and double-capture credits. Needs a clean loop impl, next patch.

## Key lesson
- `release.sh <v>` bumps+commits+tags+PUSHES before deploy. If deploy fails, remote
  main+tag already point at the build-fail commit. Verify `wrangler deploy` (not just
  vitest) BEFORE pushing, or dry-run first. Fix: revert to working tree, push fix,
  `git tag -f v1.10.3 <sha>` + `git push origin refs/tags/v1.10.3:refs/tags/v1.10.3 --force`.
- vitest (esbuild transform) can pass code that real `wrangler deploy` esbuild rejects.
  Always dry-run or deploy-verify; don't trust vitest alone for build-safety.

## Post-deploy verification
- /v1/health = v1.10.3, ok:true, production
- crews/workers 200; auth 401 fail-closed; db ok; legacy 404.
- Version ID 2e657105-e321-4871-bd58-89a5cc3db95f

## Follow-up (not urgent)
- Re-implement worker STEP_TIMEOUT auto-retry with clean for-loop (no recursion,
  named `timeoutRetryBudget`, single capture guard). Consider backlog item.
