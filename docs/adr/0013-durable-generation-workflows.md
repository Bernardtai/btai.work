# ADR-0013: Durable long-running generation via Cloudflare Workflows

- **Status:** Accepted (amended 2026-08-02 — **pilot only**)
- **Date:** 2026-08-02
- **Related:** ADR-0004 / 0008 (Credits ledger), ADR-0012 (Official Crew lifecycle — orthogonal), `docs/tasks/long-running-generation-resilience-plan-2026-08-02.md`

## Context

Image/video generation previously ran as **in-invocation long polls** inside the Queue consumer, bounded by overlapping walls (task ~12m, media step ~10m, video poll ~15m, Queue consumer **15m**). Timeouts marked Task `failed` and **released** reservations even when the provider job could still be running — false failure + wrong ledger + no resume cursor.

Cloudflare docs (2026-08-02): Workflows support long-lived instances; `step.sleep` does not consume concurrency; per-step wall is unlimited but steps should not busy long-poll; Queues remain for short dispatch.

## Decision

1. **Cloudflare Workflows** (`GenerationWorkflow`) orchestrate durable media waits; **D1 `provider_jobs`** is progress/lease SSOT (per `task` + `attempt` + **`stage_key`** after migration 0014).
2. **Queues** only short-dispatch Workflow create (deterministic instance id `gen-{taskUuid}-a{attempt}`, no colon) + DLQ/`max_retries`; **Cron** runs reconciler.
3. **No short total generation deadline.** Stall uses `last_progress_at` + provider evidence; zombie **safety horizon** → `needs_reconciliation` / `manual_review` (hold funds — never auto release/capture).
4. **Provider split:** Runware `submitI2IOnce` / `checkOnce` / `fetchArtifact`; reuse existing client (no second provider map). Workflow **must not** call `executeTask` or `submitAndPoll*`.
5. **Feature flag** `GENERATION_ORCHESTRATOR=on` + `GENERATION_WORKFLOW` binding:
   - **Pilot only** (`DURABLE_GENERATION_CREW_IDS` = Photo Restyle). Flag **off** → pilot stays on **legacy** path (telemetry `legacy_non_durable`); does **not** fail-close or lock the crew.
   - Flag **on** + binding missing → Queue **retry** before provider submit (no terminal fail / no orphan hold).
   - Rollback = flag off stops **new** durable dispatch; in-flight Workflows + reconciler continue (never re-enable silent 12m kill+release for durable jobs).
6. **Timeout semantics:** platform step attempt timeouts are short; soft timeout / exhausted retries → `degraded` / `needs_reconciliation` + hold; reconciler harvests. Do not rely on callback catch of CF wall timeout.
7. **Billing:** durable pilot finalize is single-owner (Workflow / reconciler via ledger idempotency). Legacy `executeTask` path unchanged. Never dual-owner with Workflow + `executeTask`.
8. **ADR-0012 lifecycle** unchanged — this ADR only covers execution durability / capture-release correctness during waits.

## Amendment (2026-08-02): Photo Restyle pilot only

**Complete durable path today:** `official.photo-restyle-size-pack` only — single I2I stage (`stage_key=restyle`) + local size convert + one capture.

**Not durable yet** (remain legacy Queue/`executeTask` long poll until per-stage Workflow exists):

1. brand / social image packs (multi-stage)
2. idea-to-video / snow-scene short
3. wallpaper / illustrated packs
4. other multi-submit media crews

Do **not** claim all long-media tasks are durable. Expanding `DURABLE_GENERATION_CREW_IDS` requires a finished per-stage submit/check/sleep/finalize pilot for that crew.

## Consequences

- Only crews in `DURABLE_GENERATION_CREW_IDS` may enter Workflow dispatch when flag `on`.
- Architecture supports additional `stage_key` rows per task/attempt; multi-stage crews migrate incrementally.
- Local miniflare Workflow execution may be limited — orchestrator unit tests (fake step/sleep) are the CI gate; production enablement needs Workflows-capable staging + flag `on` after proof.

## References

- https://developers.cloudflare.com/workflows/build/workers-api/
- https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/
- https://developers.cloudflare.com/workflows/reference/limits/
- https://developers.cloudflare.com/queues/configuration/javascript-apis/
- Runbook: `docs/tasks/long-running-generation-runbook-2026-08-02.md`
