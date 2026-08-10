# jcode task — P1-A + P1-E: GEO auto-remap (Owner §F = AUTO-REMAP) + region→NEEDS_REQUOTE path

Repo: /Users/bernard/Desktop/btai_v2 (Cloudflare Worker TS + React). Fix code + tests only. Do NOT commit/deploy/push. Run vitest (`env -u OPENROUTER_API_KEY npx vitest run <files>`) + `npm run build --prefix apps/web`.

## Owner decision (2026-08-10)
Bernard chose **AUTO-REMAP** (not suggest-only) for geo-blocked workers: when a worker in a plan/quote is unavailable in the user's region, the system **automatically remaps to an equivalent-capability, geo-eligible worker, recomputes the quote price (price may change), and transparently notes it** — Role-forward, never silent cross-model, never changes the user's intended deliverable. If NO equivalent candidate exists → fall back to `WORKER_GEO_UNAVAILABLE` / `NEEDS_REQUOTE` with human copy.

## Verified current state
- `worker/src/geo/filter.ts`: `filterWorkersByGeoPolicy(...)` → `{ eligible, denied: [{worker_id, decision}] }`; `buildGeoPolicyContext({mode})` sets `apply: geoRoutingApplies(mode)` (true only when enforce).
- `worker/src/geo/remap.ts`: `GeoReplacementSuggestion { capability_class, suggested_worker_ids, suggested_worker_refs }` and an internal `candidatePool` that already finds same-capability-class, runtime_ready, geo-eligible replacement workers for a denied worker. There is a function that builds suggestions (find how `suggested_worker_refs` is produced — look for the function that returns `GeoReplacementSuggestion`).
- `worker/src/geo/mode.ts`: `geoRoutingApplies(mode)` / `resolveGeoRoutingMode`; `GEO_ROUTING_MODE` currently `shadow` in wrangler (dev + prod).
- Quote path: `worker/src/quotes/service.ts` + `worker/src/quotes/routes.ts`; crew plan steps carry a worker_ref and an Artifact `reads`/`writes`; pricing via `worker/src/pricing` (rate card). `WORKER_GEO_UNAVAILABLE` is raised in the quote/routes path (see quotes/routes.ts ~8/59-65).
- `worker/src/geo/geo-policy.test.ts` exists; `worker/src/quotes/quotes.test.ts` exists.
- Frontend: P0-D already differentiated geo vs capacity in `NeedsRequotePanel` and added `geo.remapAlternative`/`geo.unavailableSuggest`/`geo.noVpnHint` i18n + `quote.dependencyUnavailable`. Chat/task recovery uses `error_code`.

## Goal & behaviour
Design a **single geo-remap function** and call it at Quote/MVC time so auto-remap behaves as decided. Concretely:

### 1. Auto-remap resolver (pure, testable)
Add `worker/src/geo/auto-remap.ts` exporting something like:
`autoRemapDeniedWorkers({ planSteps, workers, normalized, mode, catalog })`
- For each step whose worker_ref is geo-DENIED (when geo applies), select the **top** equivalent-capability, runtime_ready, geo-eligible replacement (reuse remap.ts candidate logic / `suggested_worker_refs[0]`), and produce a remap record: `{ original_worker_ref, remapped_worker_ref, capability_class, notice: true }`.
- If a denied step has **no** equivalent candidate, keep it denied (do NOT silently drop).
- Return `{ remaps, remaining_denied }`.
- Respect mode: if `!geoApplies` (shadow), still produce the remap records for telemetry/audit BUT do not change behavior elsewhere automatically (see below).

### 2. Apply at Quote time (P1-A), gated by enforce
In the Quote build path (`worker/src/quotes/service.ts` or wherever crew plan steps are validated/quoted):
- When a crew plan step is geo-denied AND geo applies (enforce):
  - auto-remap to the top candidate, **recompute price** for that step using the remapped worker's rate card (reuse existing pricing), and emit the quote with the remapped worker_ref + a **`geo_remap_notice`** (array or boolean) on the quote.
  - Do NOT change the user's deliverable/must_include; only swap the executing worker to an equivalent-capability one.
  - Role-forward: the notice/UI shows only "used an equivalent role (price may change)" — no model/provider/key.
- When geo does NOT apply (shadow): do NOT change the quote behavior (keep existing deny-with-suggestion), but **emit a telemetry/observability log** of the would-be remaps (reuse `worker/src/telemetry/provider-events.ts` or a console.info `[btai-geo]` line) so we can validate the matrix before flipping enforce.
- If a denied step has no equivalent → keep existing `WORKER_GEO_UNAVAILABLE` (with suggestion) / `NEEDS_REQUOTE` flow.

### 3. Region → NEEDS_REQUOTE (P1-E)
- Ensure that when auto-remap is NOT possible (remaining denied) OR when a post-Quote region-403 occurs, the path surfaces `NEEDS_REQUOTE` semantics (already scaffolded) with the geo copy from P0-D — i.e. recovery re-fires a new Quote with remapped step or honest denial. Confirm the `NEEDS_REQUOTE` envelope is produced on these paths and that the frontend `NeedsRequotePanel`/chat recovery renders `geo.remapAlternative` + `Request a new Quote` (P0-D keys). If any wiring is missing, add it.
- No silent cross-model recovery: auto-remap must stay within the same capability class and NOT silently swap to a different logical model without the notice; if a swap would cross logical model, that's fine ONLY when it's the equivalent-capability worker and the notice is set (per Owner decision). Do not cross into a different deliverable type.

### 4. Tests (strong)
- `worker/src/geo/auto-remap.test.ts` (new): given a plan with a geo-denied worker + a same-class available worker → auto-remap picks it, re-prices, sets notice; denies stay when no candidate; shadow mode logs but does not alter.
- Extend `worker/src/quotes/quotes.test.ts` or add a quote-level test: with geo enforce, a quote containing a denied worker auto-remaps + price reflects new worker + `geo_remap_notice` present; without enforce (shadow), behavior unchanged.
- Assert Role-forward: no model/provider/key in any new user-facing copy output.
- Frontend: if you touch `NeedsRequotePanel`/recovery, add/extend test asserting geo copy shows for `NEEDS_REQUOTE`/`WORKER_GEO_UNAVAILABLE` and capacity copy for capacity (no leak).
- Run: `env -u OPENROUTER_API_KEY npx vitest run worker/src/geo worker/src/quotes worker/src/crew-lifecycle apps/web/src/components/tasks apps/web/src/components/chat` green + `npm run build --prefix apps/web`.

## Rules
- **Do NOT flip `GEO_ROUTING_MODE` to enforce** — keep shadow (default). This work makes the behavior ready + shadow-verifiable; flipping enforce is a separate deliberate release per the timing decision.
- Role-forward; no silent cross-model/deliverable change; keep Credits fail-closed and transparency.
- Do not commit/push/deploy. Report changed files + vitest results + how to validate the remap matrix in shadow.