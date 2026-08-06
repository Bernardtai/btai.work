# Official Crew Launch Standard Procedure

> **Status:** Active operational standard  
> **Date:** 2026-08-02  
> **Code:** `worker/src/catalog/official-crew-research-pool.ts`  
> **Tests:** `worker/src/catalog/official-crew-research-pool.test.ts`  
> **Related:** `docs/tasks/official-crew-quality-gates-2026-08-02.md`, ADR-0011 (supersedes ADR-0010 cardinality), **ADR-0012** (lifecycle module + Assistant eval)

---

## Purpose

Repeatable gate from research idea → Markets executable.  
**Rule:** only crews that pass the full gate and are `runtime_ready` may be `executable:true` / published to Markets. All others stay `executable:false` and **must not** appear in Markets main list.

Emergency rollback: Catalog `executable:false` (draft→publish) — never leave a failing crew Markets-visible.

---

## Procedure checklist (every official Crew)

| # | Step | Pass criteria | Evidence |
|---|------|---------------|----------|
| 1 | **Contract** | Steps, MIME handoffs, primary output, face_lock=false, honesty blockers documented | `official-crew-contract.ts` / research pool entry |
| 2 | **Runtime readiness** | Every exposed step Worker: `active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open` | Catalog seed + `runtime-capabilities` |
| 3 | **Quote ceiling** | `max_units × rate` computable; image/second caps; Reserve≤ceiling; Capture batch rules; Release on fail | `compute*Quote` + pricing tests |
| 4 | **Mock E2E** | `MOCK_AI_PROVIDERS` path produces non-placeholder artifacts; handoff order correct | Vitest / skill smoke |
| 5 | **Sample provenance** | Input/output SHA-256 or R2 key; manifest; mock vs live separated; no provider leak in UI | `design/official-crews/*/manifest.json` |
| 6 | **Automated quality gate** | MIME/ftyp/OOXML/duration/resolution/PSNR as applicable | Gate IDs in quality-gates doc |
| 7 | **Human quality gate** | Rubric avg ≥4/5 and no 1s (Snow/Idea); honesty review of tri-locale copy | Signed QA note |
| 8 | **Catalog publish** | Admin draft→publish; Markets projection only safe fields; no Edit/Clone official | ADR-0011 |
| 9 | **Emergency rollback** | Flip `executable:false`; in-flight Tasks follow Release rules | Catalog publish + ledger |
| 10 | **Durable generation (ADR-0013)** | **Pilot only** Photo Restyle Workflows + `provider_jobs`; flag default off=legacy; do not claim all long media durable | `worker/src/generation/` |

**Paid live sample:** obtain exact Quote + est. USD + sample count + cost ceiling **before** any provider call. No silent retry on moderation fail.

---

## Research pool (10) — publish status

| Rank | ID | Verdict | executable | Quote ceiling |
|------|-----|---------|------------|---------------|
| 1 | `official.structured-pdf-studio` | CONDITIONAL | **true** | 32510 Credits |
| 2 | `official.snow-scene-short` | **PASS** (aurora infra-fixed live + blind 4.8; featured_rank 12) | **true** | 64639 Credits |
| 3 | `official.idea-to-video-concept` | CONDITIONAL | **true** | 69000 Credits |
| 4 | `official.structured-illustrated-pdf` | CONDITIONAL | **true** | 8510 Credits ≈ USD 0.1021 |
| 5 | `official.social-post-pack` | CONDITIONAL | **true** | 12500 Credits ≈ USD 0.15 |
| 6 | `official.photo-restyle-size-pack` | CONDITIONAL | **true** | 3339 Credits ≈ USD 0.0401 |
| 7 | `official.mobile-wallpaper-outpaint` | CONDITIONAL | **true** | 37337 Credits ≈ USD 0.448 |
| 8 | `official.qa-polished-brief-pack` | CONDITIONAL | **true** | 810 Credits ≈ USD 0.0097 |
| 9 | `official.brand-visual-draft` | CONDITIONAL | **true** | 4506 Credits ≈ USD 0.0541 |
| 10 | `official.research-brief` (Honest Knowledge Brief) | **PASS** | **true** | 1000 Credits ≈ USD 0.012 |

**Markets executable count:** **12** (catalog `2026-08-02-official-markets-v12`). Research-pool remains 10; Document Intelligence + Short Video Mux published outside the pool. **No 13th official crew id exists.**

### Remaining blockers (no silent retry)

1. _(none for canonical 12)_ — aspirational 13th crew still undefined in domain/catalog

Batch priority for next readiness work (when paid sample budget allows):  
**Snow republish**

Emergency rollback for any published crew: Catalog `executable:false`.

---

## Output quality standardization

| Artifact | Automated | Human |
|----------|-----------|-------|
| MP4 | ftyp; duration 4–6s; 480p preset; optional PSNR; **player lineage** (preview URL = downloadable MP4 SHA) | motion/identity observation/no morph (no face-lock claim) |
| DOCX | PK + OOXML parts + key phrases; **semantic body/headings**; **preview_lineage** (source SHA + preview SHA + renderer); forbid `html_marketing_restyle` as page screenshot | structure/readability; table claim only if `w:tbl` |
| PDF | `%PDF` header; page count when renderer available | shareable finalize (never call editable) |
| Image set | PNG/JPEG non-mock size; duplicate detection; aspect; preview lineage | style coherence / prompt adherence |
| Text / Knowledge brief | required sections; forbidden unsupported claims; draft≠review when claimed; honesty/source ledger | **must** disclose non-live-search |

### Preview lineage (publish invariant)

Every Markets sample poster/preview MUST include `preview_lineage` in the crew sample manifest:

- `source_artifact_sha256` — exact downloadable artifact
- `preview_sha256` — Markets preview bytes
- `renderer` — one of `docx_page_raster` | `pdf_page_raster` | `video_frame_extract` | `image_thumbnail` | `honest_text_extract`
- `renderer_version`, `rendered_at`, `honesty_note_en`

**Forbidden:** `html_marketing_restyle` labeled as DOCX/PDF screenshot. If LibreOffice/Word is unavailable, use `honest_text_extract` and disclose “download to view layout”.

### Publish invariant (executable:true)

Requires **all** of: contract → runtime readiness → Quote ceiling → mock E2E → live sample provenance → **semantic quality gates** → **preview lineage PASS** → human rubric → catalog publish.

Code: `worker/src/catalog/preview-lineage.ts`, `worker/src/catalog/semantic-quality-gates.ts`, `worker/src/catalog/official-crew-roster.ts`.

---

## Lifecycle module (ADR-0012)

Deep module: `worker/src/crew-lifecycle/` — projects definitions from existing contracts/roster (no second catalog SSOT). Stages: contract → input_mode → capability preflight → quote → runtime health → artifact envelope → semantic → preview lineage → review → publish → ledger/docs.

Assistant feedback loop: `worker/src/assistant-eval/` (deterministic, unpaid).

Postmortem: `docs/tasks/official-crew-lifecycle-postmortem-2026-08-02.md`  
Agent checklist: `docs/agents/official-crew-dev-checklist.md`

## Commands (local, free)

```bash
npm run crew:lifecycle-check
npm run crew:scaffold -- --id=official.example --dry-run
npm run crew:incident-run              # CI: exit 1 if open/unfixed or regression fail
npm run crew:incident-run -- --allow-open   # exploration; still labels open
npm run assistant:official-tools-eval  # production-path baseline — not AI intelligence
npx tsx scripts/official-crew-samples.mts --quote-only
```
