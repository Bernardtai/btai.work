# Official Crew Development Workflow — Postmortem (2026-08-02)

> Evidence-based structural root causes (not symptom lists).  
> Code: `worker/src/crew-lifecycle/` · ADR-0012 · Launch Standard update.

## Root-cause classes

| Class | Structural cause | Evidence | Mitigation in lifecycle module |
|-------|------------------|----------|--------------------------------|
| **input** | Input/output contract scattered; UI guessed mode from crew id / substrings | `apps/web/src/lib/crewRunInput.ts` historically defaulted unknown → `snow_photo`; idea/proposal needed explicit sets | `OFFICIAL_CREW_INPUT_MODES` + `input_mode` checker stage; red test wrong override |
| **preflight** | Provider constraints not centralized (Seedream pixels, Riverflow `negativePrompt`, outpaint extents) | Photo restyle live FAIL `unsupportedParameter: negativePrompt` (`docs/tasks/photo-restyle-size-pack-slice-2026-08-02.md`); wallpaper Seedream 1024² reject (`wallpaper-outpaint-contract.ts`) | `capability-adapters.ts` seam |
| **preflight** | `runtime_ready` static ≠ dependency health | Snow dry-run: `video_processor` not bound → silent/`mux_deferred` (`docs/tasks/official-crew-sample-dry-run-2026-08-02.md`); snow aurora required health preflight in manifest | Health snapshot + hard vs optional |
| **provider** | Optional processor treated as hard abort of main path | Pre-fix: unbound video_processor threw before I2V; fixed soft-resolve (`docs/tasks/snow-aurora-slice-2026-08-02.md`) | `video_processor_mux_optional` vs hard mux |
| **preview** | Preview/download not homologous; marketing restyle as “screenshot” | Launch Standard forbids `html_marketing_restyle`; `preview-lineage.ts` | Artifact envelope + exact SHA match |
| **semantic** | QA = magic bytes / existence only | Semantic gates module added (`semantic-quality-gates.ts`); prior gates docs listed MIME-only | Envelope `semantic_result` + checker stage |
| **publish** | Catalog / docs / ledger / Markets drift | Ledger invariant tests lock USD **2.010796**; roster vs research pool vs Markets counts | `ledger_docs_catalog` stage |
| **contract** | Tests locked constants / scaffold exceptions | ADR-0011: no scaffold grandfather; cardinality myths | Checker asserts invariants, not frozen N=3 |

## Continuous loop

1. Incident → `design/official-crews/incident-fixtures/*.json` (no secrets)  
2. Red test in `lifecycle-structural.test.ts` (or focused adapter test)  
3. Fix adapter / contract / definition projection  
4. Green + `official-crew-lifecycle-check` all 12 PASS  
5. Add Assistant eval case when selection/planning behavior regressed  

## Commands

```bash
npx tsx scripts/official-crew-lifecycle-check.mts
npx tsx scripts/official-crew-scaffold.mts --id=official.example --outcome="..."
npx tsx scripts/assistant-official-tools-eval.mts
npx vitest run worker/src/crew-lifecycle worker/src/assistant-eval
```
