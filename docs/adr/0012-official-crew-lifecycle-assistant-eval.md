# ADR-0012: Single Official Crew Lifecycle + Assistant Eval Feedback Loop

- **Status:** Accepted
- **Date:** 2026-08-02
- **Related:** [ADR-0011](0011-official-markets-staged-publication.md), `docs/procedures/official-crew-launch-standard.md`

## Context

Official Markets now ships **12** executable crews (catalog `2026-08-02-official-markets-v12`) under ADR-0011 staged publication. Launch Standard gates exist as docs + scattered contracts, but failures still clustered around **structural** gaps: input-mode guessing in UI, provider constraints not preflighted at one seam, `runtime_ready` confused with dependency health, optional mux hard-blocking I2V, preview/download non-homology, magic-byte-only QA, and catalog/docs/ledger drift. Assistant improvements lacked a **deterministic, unpaid** eval corpus tied to official tools/Crews.

Parallel “second catalog” documents would drift. We need one deep module that **projects and validates** existing contracts/roster/research pool.

## Decision

1. **Single Crew lifecycle interface** (`worker/src/crew-lifecycle/`):  
   `define/validate contract → capability health preflight → quote policy → reserve → execute → capture/release → artifact semantic validation → exact preview lineage → independent review → publish/rollback`.
2. **Canonical definition** is a **projection** of `OFFICIAL_CREW_CONTRACTS` + roster + research pool + input modes — not a duplicate SSOT.
3. **Capability adapters** own provider constraints (Seedream pixels, Riverflow no `negativePrompt`, outpaint extents, video_processor hard vs optional).
4. **Lifecycle checker** (`scripts/official-crew-lifecycle-check.mts`) emits machine-readable PASS/FAIL per stage; `executable:true` requires overall PASS.
5. **Scaffold** creates `executable:false` skeletons + checklist only.
6. **Assistant official-tools eval harness** (`worker/src/assistant-eval/`, `scripts/assistant-official-tools-eval.mts`) is deterministic and unpaid; scores selection / inputs / plan / health policy / honesty — **never** claims the model “got smarter.”
7. **Incident fixtures** under `design/official-crews/incident-fixtures/` (no secrets): each production failure becomes a red test before adapter/contract fixes.
8. Ledger total remains invariant (**USD 2.010796**) unless a new approved live sample updates it via existing ledger process.

## Amendment — execution enforcement (2026-08-02 review)

Audit-only checker was insufficient. Remediation:

1. **Execution seam:** `runConstraintPreflight` / `assertConstraintsOrThrow` are called from provider/pipeline paths (Runware Riverflow/Seedream submit, wallpaper outpaint, photo-restyle, snow optional mux, short-video-mux hard dependency) — not only the lifecycle checker.
2. **Checker honesty:** `executable:true` missing `preview_lineage` / semantic / independent review is **FAIL** (not WARN). Disk SHA recompute validates samples; blocking WARN fails publish.
3. **Assistant eval:** uses production `resolveOfficialCrewForIntent` + `verifyCrewPlan`; scorecard is a **deterministic production-path regression baseline**, not an intelligence claim.
4. **Input modes:** SSOT mirrored as `plan/official-crew-input-modes.json` (web) + `worker/src/crew-lifecycle/input-modes-data.ts` (Workers-safe, no `fileURLToPath`/`fs` at runtime import); unknown ids fail closed; sync tested.
5. **Scaffold:** strict `official.<kebab-slug>` only; path sandbox under catalog/design roots; CLI rejects traversal with exit 1 and prints dry-run paths.
6. **Seedream submit guard:** `normalizeAndAssertSeedreamSize` → `submitAndPollT2I` last-line guard (original/normalized evidence); pipelines share this seam.
7. **Mux health:** hard path probes backend/`healthProbe` (never hardcoded `dependency_healthy:true`); Snow optional still defers.
8. **Incident runner:** `npm run crew:incident-run` — CI default exit≠0 when open/unfixed or fixed-regression fails; `--allow-open` for exploration (still labels open).
9. **Claimed SHA:** executable missing claimed hash FAILs (no `?? diskSha` self-heal).
10. **Assistant acceleration:** `accelerateOfficialCrewFromIntent` on chats path — hint only; still `verifyCrewPlan`; wrong modality rejects hint.

Supersedes any implication that checker-only PASS equals execution-safe.
