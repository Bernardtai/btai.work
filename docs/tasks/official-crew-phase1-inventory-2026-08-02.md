# Official Crew Phase-1 inventory (verified 2026-08-02)

> Staff Engineer phase-1: **盤點 → 確認 Batch 1 已落地 → Snow Quote-only → 驗證**.  
> **Paid spend this session: USD 0.** No commit / push / deploy. No Snow live retry.

## Handoff vs reality

| Claim (stale handoff) | Verified |
|-----------------------|----------|
| Markets only shows 3 crews | **False** — catalog `2026-08-02-official-markets-v12`, **12** `executable:true` |
| Snow live rejected + scaffold | **Superseded** — aurora live PASS + BGM; sample non-scaffold |
| Batch 1 (Social / Photo Restyle / Structured PDF) still to build | **Already published** — do not redo; residual honesty blockers only |
| npm test ~599 | Re-verify this session (see verification section) |

## Research pool (10) — status

> **CONDITIONAL** = Launch Standard 可上架（`executable:true`）但保留誠實殘留限制（例如無 PDF ref／draft-only）；**不是** FAIL-to-publish。

| # | ID | Verdict | executable | Quote ceiling | Runtime | Notes |
|---|-----|---------|------------|---------------|---------|-------|
| 1 | `official.structured-pdf-studio` | CONDITIONAL | **true** | 32510 | ready | DOCX primary; **no PDF ref**; no `w:tbl`; cross-app smoke not run |
| 2 | `official.snow-scene-short` | **PASS** | **true** | 64639 | ready | Aurora + BGM; prefer landscape sources |
| 3 | `official.idea-to-video-concept` | CONDITIONAL | **true** | 69000 | ready | Silent sample honesty if mux deferred |
| 4 | `official.structured-illustrated-pdf` | CONDITIONAL | **true** | 8510 | ready | PDF finalize; **Batch 1 complete** — not redone |
| 5 | `official.social-post-pack` | CONDITIONAL | **true** | 12500 | ready | **Batch 1 complete** |
| 6 | `official.photo-restyle-size-pack` | CONDITIONAL | **true** | 3339 | ready | **Batch 1 complete** |
| 7 | `official.mobile-wallpaper-outpaint` | CONDITIONAL | **true** | 37337 | ready | |
| 8 | `official.qa-polished-brief-pack` | CONDITIONAL | **true** | 810 | ready | |
| 9 | `official.brand-visual-draft` | CONDITIONAL | **true** | 4506 | ready | Draft only — not full VI |
| 10 | `official.research-brief` | **PASS** | **true** | 1000 | ready | **NOT** live web search |

Pool-外 Markets: `official.document-intelligence`, `official.short-video-mux` → total executable **12**. FAIL-to-publish: **0**.

## Batch 1 decision

- Social Post Pack / Photo Restyle / Structured Illustrated PDF: **gate already passed** (lifecycle overall PASS + live samples + manifests).  
- Editable Proposal: **not redone**; residual CONDITIONAL evidence kept honest (no PDF reference claim, no tables claim).  
- No new `executable:true` flips this session (already true).

## Snow (this session)

- Package: `design/official-crews/snow-scene-short/next-sample-quote.json`  
- Doc: `docs/tasks/snow-next-sample-quote-2026-08-02.md`  
- Live attempt (approved): wallpaper.png → **FAIL_TECHNICAL** (640×640 ≠ 480p preset); see `docs/tasks/snow-wallpaper-live-fail-technical-2026-08-02.md`  
- Markets sample **unchanged** aurora PASS `470d3b18…`; attempt staged under `.scratch/snow-wallpaper-live-attempt-20260802/`  
- Provider USD this attempt: **0.342463**; ledger total **2.353258**

## External API cost

**USD 0** this session.

## Verification (this session)

| Check | Result |
|-------|--------|
| Focused vitest (provenance + research pool + social/photo/illustrated + pricing + lifecycle) | **90 PASS** |
| `npm test` | **798** tests / **139** files PASS |
| `npm run build --prefix apps/web` | **PASS** |
| Playwright `markets-catalog.mock` + `nav-shell.mock` | **8 PASS** (12 Markets cards) |
| `npx tsx scripts/official-crew-lifecycle-check.mts` | **12/12 overall PASS** |
| `npx tsx scripts/assistant-official-tools-eval.mts` | **9/9** cases PASS |
| Root `npm run lint` | **N/A** (no lint script); IDE lints clean on touched test |
| `tsc -p apps/web --noEmit` | Pre-existing errors in unrelated files (ListRow/api/showcase/sync) — not introduced this session |
| Paid provider / commit / push / deploy | **None** |

## Files touched this session

- `design/official-crews/snow-scene-short/next-sample-quote.json` (**new** + blocked_sources incl. alternate.jpg)
- `docs/tasks/snow-next-sample-quote-2026-08-02.md` (**refresh** — landscape-only; supersede people-photo advice)
- `docs/tasks/official-crew-phase1-inventory-2026-08-02.md` (**new** / updated)
- `worker/src/catalog/official-crew-sample-provenance.test.ts` (bind `computeSnowQuote` + hard-cap)
- `worker/src/catalog/snow-next-sample-source.ts` (**new** — realpath + blocked_sources hard gate)
- `worker/src/catalog/snow-next-sample-source.test.ts` (**new** — symlink / `..` / broken / missing)
- `scripts/official-crew-samples.mts` (default wallpaper.png; gate **before** `loadEnvKey`; cached source)
