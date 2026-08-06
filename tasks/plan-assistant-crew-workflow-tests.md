# Plan: Assistant create-crew workflow tests + fixes

> **Status**: **done** — Example A + B workflow tests green; chat Start My Crew `POST /v1/tasks` 409 fixed (2026-07-30)  
> **Date**: 2026-07-30  
> **Scope**: Example A (promo PDF) + Example B (shark I2V); stop reactive guessing; chat in-place Crew Run

---

## Phase 0 — Diagnosis

### 1. `runtime_ready: true` in seed (catalog_version `2026-07-30-doc-assemble-ready-v1`)

| Worker id | Role | Notes |
|-----------|------|-------|
| `researcher.junior.deepseek-v4-flash` | researcher | text |
| `researcher.senior.gemini-3.1-pro-preview` | researcher | text |
| `writer.mid.gemini-3.5-flash-lite` | writer/clerk | text |
| `quality_inspector.junior.deepseek-v4-flash` | clerk | text |
| `text_normalizer.utility.local` | local_tool | text |
| `transcript_cleaner.utility.local` | local_tool | text |
| `document_assembler.utility.local` | document_assembler | **md→PDF** |

**Not ready (blocking media):**

| Worker | Why it matters |
|--------|----------------|
| `animator.mid.seedance-2.0-fast` | Example B I2V — Runware Seedance exists in snow pipeline but gate closed |
| `graphic_designer.junior.seedream-5.0-lite` | Illustrated PDF — Seedream exists; assembler is text-only layout today |

Local D1: `catalog/store` already refreshes same-version published with fewer `runtime_ready` than seed in **dev**. Stale allowlist → empty → `CREW_DRAFT_UNAVAILABLE` 400 was a real root cause; regression covered by `worker-context.test.ts` + store tests.

### 2. Why illustrated PDF is refused

1. **Planner LLM** still invents “workers only Markdown/TXT / no PDF layout” essays despite `document_assembler` in allowlist (prompt partially fixed; LLM non-deterministic).
2. **`graphic_designer` not `runtime_ready`** → honest path is **text PDF** via writer/researcher → assembler; illustrated is optional.
3. **Assembler** (`skill.document.assemble` / `pdf-from-markdown`) is text PDF — `embed_images` config exists but layout is not illustrated; product should **not** block on illustrated.
4. **capability_gap → UI CTA**: `draftAndPersistMyCrew` maps gap → `no_match` + `build_crew_cta: true` → user must click「建立 Crew」→ same draft → **400**.

### 3. build-crew 400 root cause

`CrewDraftError` / `CREW_DRAFT_UNAVAILABLE` when:

- allowlist empty (stale catalog), **or**
- planner `draftCrew` returns `capability_gap`, **or**
- `resolveDraftPlan` cannot map steps onto allowlist

Not an HTTP routing bug — draft outcome is the 400 body.

### 4. Auto-create-after-confirm

`resolveAssistantPlannerOutcome` auto-builds only when:

- `matches`, or
- `no_match && build_crew_cta`

If live planner returns endless `need_clarification`, or draft gap surfaces as CTA without success, user is stuck. Missing: **server-side confirm / PDF-intent override** that forces draft+persist when assembler is allowlisted.

### 5. Gap matrix

| Need | Example A | Example B | Seed before fix |
|------|-----------|-----------|-----------------|
| Grill + options locale | zh-CN/mixed | en/zh ok | stub + OpenRouter |
| Auto My Crew after confirm | **required** | required | flaky (LLM gap / CTA) |
| PDF output worker | `document_assembler` | — | ready |
| Illustrated PDF | prefer if designer ready | — | designer **not** ready → text PDF OK |
| I2V worker | — | animator Seedance | **not** ready |
| build-crew ≠ 400 | **required** | required | fails on gap |
| Execute path | text→PDF Lane A/B | thin Runware I2V | I2V only via official snow |

---

## Phase 1 — Workflow tests

File: `worker/src/chats/workflow-examples.test.ts`

- **Example A**: scripted grill answers → `crew_plan` auto-created; steps ⊆ allowlist; includes document assembler; **not** capability_gap; HTTP build-crew **201**.
- **Example B**: shark I2V fixture → `crew_plan` with runtime_ready video/animator **or** fail with stable `capability_gap` code (after fix: expect success).
- Stub planner + OpenRouter fetch stub (no live key required).
- Optional live gated by `OPENROUTER_API_KEY` (skip if missing).

---

## Phase 2 — Fixes (planned)

1. **Catalog**: mark `animator.mid.seedance-2.0-fast` `runtime_ready: true`; add `config_defaults` `{ duration: 5, resolution: "480p" }`; bump `catalog_version`.
2. **Deterministic PDF draft fallback**: if requirement wants PDF and assembler in allowlist, never return capability_gap for that case (override LLM gap).
3. **Auto-build**: detect confirm / clear PDF+assembler → force draft+persist (no manual CTA required for success path).
4. **Planner prompts**: reinforce PDF + I2V allowlist rules (cheap model unchanged).
5. **Thin I2V execute**: Lane C/B Runware video → `submitAndPollI2V` (same image first+last when no end frame); wire `runwareApiKey` through execute options.
6. Update Day-1 allowlist tests to include animator.

---

## Account test note

- Automated path: `seedAuthSession` / `test-user-1` (same as unit tests) — **no secrets printed**.
- `bernardtai@gmail` is Google OAuth consumer; local authenticated API script uses seeded session cookie against app tests / `localhost:8787` when wrangler is up.
- Manual: log in as that Google account → `/app/chats` → paste Example A → confirm options → expect My Crew without opaque 400.

---

## What we fixed (shipped 2026-07-30)

### Catalog
- Bumped `catalog_version` → `2026-07-30-animator-i2v-ready-v1`
- Marked `animator.mid.seedance-2.0-fast` `runtime_ready: true` with `config_defaults` `{ duration_seconds: 5, resolution: "480p" }`
- Clarified assembler + animator descriptions for planner
- Day-1 allowlist now **8** workers (prior 7 + animator)

### Root causes addressed
1. **PDF refuse / CTA loop**: LLM `capability_gap` despite assembler → **deterministic PDF override** (`deterministic-draft.ts`) + chats layer forces cover when PDF/I2V intent + allowlist can deliver
2. **build-crew 400**: same gap path; override + empty-allowlist refresh (prior) → 201 with assembler steps
3. **Auto-create missing**: confirm text + clear covered intent now **force draft+persist** (no manual「建立 Crew」required for success)
4. **Example B blocked**: animator not ready → enabled; thin Runware I2V in `execute/dispatch.ts` (same image first+last, ≤5s 480p)
5. **Chat Start `POST /v1/tasks` 409 `SNAPSHOT_INVALID`**: My Crew Quote used canonical catalog `worker_id`s (`writer.mid.…`, `researcher.junior.…`) while relational `worker_versions` seed only had **legacy** ids (`writer.standard`, …). `createTaskStepsFromSnapshot` → `SNAPSHOT_WORKER_VERSION_MISSING:*` → routes mapped all `SNAPSHOT_*` to 409 “Quote execution snapshot is missing or invalid.” Snow worked because snow snapshots set `legacy_worker_id: animator.standard`. Fix: My Crew quote now fills `legacy_worker_id` from catalog `legacy_ids`; Task create **materializes** published `workers`/`worker_versions` for canonical ids before CAS consume; execute prefers snapshot `step_plans.worker_id`. Chat UI no longer marks done on fake timers when API 409s — surfaces `code: message` and resets to plan.

### Tests
- `worker/src/chats/workflow-examples.test.ts` — Example A + B green (live OpenRouter skipped without key)
- Updated Day-1 / crews / quote / resolve / execute thin-I2V tests
- **`worker/src/tasks/my-crew-quote-task.test.ts`** — Day-1 PDF My Crew createQuote → createTask **201** (not 409); researcher-without-legacy materializes version
- No Playwright in `apps/web` / root (no `playwright.config`); regression is API-level vitest e2e (same path as chat Start)

### Remaining gaps
- Thin I2V skips full snow hybrid (vision/end-scene/BGM mux) — intentional minimum path for My Crew
- Local D1: restart `wrangler dev` / rely on same-version ready-count refresh so published picks up T2I designer
- `bernardtai@gmail` OAuth: exercise manually in UI; service tests cover same draft path via `seedAuthSession`
- Optional later: add Playwright under `apps/web` for full browser chat smoke

---

## Follow-up — T2I wallpaper + snow-remix hydrate (2026-07-30)

### Catalog
- Bumped `catalog_version` → `2026-07-30-t2i-seedream-ready-v1`
- Marked `graphic_designer.junior.seedream-5.0-lite` `runtime_ready: true` with `config_defaults.image_size`
- Day-1 allowlist now **9** workers (prior 8 + graphic designer)

### Fixes
1. **T2I path**: thin Runware `submitAndPollT2I` in `execute/dispatch.ts`; deterministic T2I draft; planner prompts forbid “no image workers” when designer allowlisted; wallpaper mis-drafted as animator is overridden to designer
2. **Auto-build / auto-start**: clear T2I briefs auto-create My Crew (no「建立 Crew」CTA); chat `CrewPlanCard` auto-starts run once when plan is fresh
3. **snow-remix 404**: `hydrateMyCrewById` skips non-`crew_` / local demo ids; store no longer seeds selected id to `crew-snow-remix`; My Crews desktop never navigates to seed ids
4. **Nested `<button>`**: `ShowcaseSequenceChipButton` is a `div` unless interactive; WorkerResultsPanel no longer nests chip `onClick` inside row button

### Tests
- `worker/src/planner/deterministic-draft.test.ts`
- Example C in `workflow-examples.test.ts`
- `apps/web/src/state/myCrewsStore.ids.test.ts`
- thin T2I in `execute/execute.test.ts`
