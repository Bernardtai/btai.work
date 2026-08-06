# Long-running generation runbook

- **Date:** 2026-08-02
- **ADR:** [0013](../adr/0013-durable-generation-workflows.md) (**pilot only** — Photo Restyle)

## Scope (honest)

| Crew | Durable today? |
|------|----------------|
| `official.photo-restyle-size-pack` | **Yes** (pilot; stage `restyle`) when `GENERATION_ORCHESTRATOR=on` + Workflow binding |
| brand / social / idea / snow / wallpaper / illustrated / other multi-stage | **No** — legacy path; do not claim durable |

### Remaining migration order

1. brand / social image packs  
2. idea-to-video / snow-scene short  
3. wallpaper / illustrated packs  
4. others  

Each requires a real per-stage Workflow (not wrapping `executeTask`).

## Flags

| Var | Meaning |
|-----|---------|
| `GENERATION_ORCHESTRATOR=off` | **Default.** Pilot uses **legacy** path (non-durable telemetry). Other crews unchanged. Does **not** fail-close Photo Restyle. |
| `GENERATION_ORCHESTRATOR=on` | Pilot dispatches Workflow instance id `gen-{taskUuid}-a{attempt}` (no colon). Requires `GENERATION_WORKFLOW` binding; missing binding → Queue **retry** (no terminal fail / orphan before submit). |

**Production rollout:** staging proof first; keep production flag **off** until verified.  
**Rollback:** set `off` — stops **new** durable dispatch; in-flight Workflows + reconciler continue. Does **not** re-introduce silent 12m kill+release for already-submitted durable jobs.

## States (provider_jobs)

`queued → submitting → provider_processing → artifact_ready → validating → succeeded`  
Hold (non-terminal): `degraded`, `stalled`, `needs_reconciliation`  
Terminal: `succeeded` \| `failed` \| `cancelled`  

`artifact_ready` is **not** terminal — fetch/continue/capture must finish (Workflow or reconciler).

## Ops actions

| Symptom | Action |
|---------|--------|
| User sees delayed / stalled | Check D1 `provider_jobs.last_progress_at`, `next_check_at`; reconciler cron re-queries provider |
| `manual_review` / safety horizon | Inspect provider job; harvest late success or confirm dead then release **once** |
| Orphan reservation with never-submitted job | Release only if task cancelled/failed safely |
| Flag on, Workflow binding missing | Messages retry; do not mark task terminal failed |
| DLQ `btai-task-queue-dlq` | Inspect poison messages; fix then redrive |

## Never

- Release on soft timeout / network unknown / stalled
- Double capture/release (ledger unique by reference)
- Call `executeTask` / `submitAndPoll*` inside Workflow
- Blind resubmit when submit response lost — reconcile by known taskUUID / job id → `needs_reconciliation`
- Log secrets, prompts, raw provider payloads, or model ids to consumer UI
- Expand durable allowlist without a finished per-stage pilot
