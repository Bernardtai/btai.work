# Official Crew Research Pool — Final status (2026-08-02)

> **Current SSOT report** for Official Crew Markets launch (catalog **`2026-08-02-official-markets-v12`**).  
> Supersedes earlier drafts in this file that still listed Snow FAIL / Markets 9 / cost 1.654127.  
> Companion roster: `docs/tasks/official-crew-canonical-roster-2026-08-02.md` · typed: `worker/src/catalog/official-crew-roster.ts`  
> Rule: **strict_lt USD 4.50** actual provider spend. **No silent retry** of failed slices. **No scaffold grandfather.**  
> Sources: research pool TS, `design/official-crews/cost-ledger.json`, per-crew manifests, Launch Standard.

## Summary

| Metric | Value |
|--------|--------|
| Catalog official IDs | **12** |
| Research pool size | **10** |
| Markets `executable:true` | **12** |
| PASS / CONDITIONAL (published) | 12 live (Snow + Knowledge + Doc Intel + Mux PASS; others CONDITIONAL/PASS per manifest) |
| FAIL-to-publish (current) | **0** |
| Cumulative provider USD | **2.010796** |
| Remaining under 4.50 | **2.489204** |
| Catalog version | `2026-08-02-official-markets-v12` |
| 13th crew | **Does not exist** (aspirational only) |

## Per-crew current status (12)

| Rank | Crew ID | Verdict | executable | featured_rank | Primary artifact hash (abbrev) | Provider USD | Notes |
|------|---------|---------|------------|---------------|--------------------------------|--------------|-------|
| 1 | `official.structured-pdf-studio` | PASS_CONDITIONAL_NO_PDF_REF | **true** | 1 | `sample_docx` `3d43f20c…` | ≈0.00013 | Editable DOCX; no PDF ref |
| 2 | `official.idea-to-video-concept` | PASS | **true** | 2 | concept MP4 lineage in manifest | ≈0.339 | Silent sample (mux deferred) |
| 3 | `official.social-post-pack` | PASS | **true** | 3 | `captions.md` `b780f967…` | ≈0.105 | Image pack |
| 4 | `official.qa-polished-brief-pack` | PASS | **true** | 4 | DOCX + checklist | ≈0.000236 | Blind ≈4.8 |
| 5 | `official.brand-visual-draft` | PASS | **true** | 5 | `key-visual` / sizes | ≈0.035 | Blind ≈4.8 |
| 6 | `official.photo-restyle-size-pack` | PASS | **true** | 6 | restyle + size pack | ≈0.02 | Letterbox trim |
| 7 | `official.mobile-wallpaper-outpaint` | PASS | **true** | 7 | `outpaint.png` `405d62c8…` | ≈0.092 | Outpaint **1152×1920**; size pack **1080×1920** / **720×1280** |
| 8 | `official.structured-illustrated-pdf` | PASS | **true** | 8 | `output.pdf` `d6efc5c1…` | ≈0.070 | Blind 4.8 |
| 9 | `official.research-brief` | PASS | **true** | 9 | brief + ledger | ≈0.000372 | NOT live search |
| 10 | `official.document-intelligence` | PASS | **true** | 10 | fixture DOCX extract | **0** | Pool-外; NOT OCR |
| 11 | `official.short-video-mux` | PASS | **true** | 11 | `muxed.mp4` `3d17f7d3…` | **0** | Pool-外; mux-only |
| 12 | `official.snow-scene-short` | PASS | **true** | 12 | `sample.mp4` `470d3b18…` | ≈0.356669 | Aurora + BGM; poster `43f48e0d…` |

### Preview / lineage (representative)

- Snow: poster from exact MP4 (`video_frame_extract`); web `/crew-samples/snow-scene-sample.mp4` SHA matches design artifact.
- Short Video Mux: poster from exact muxed MP4; audio stream verified.
- Proposal: honest DOCX text-extract card (not Word page raster).
- Wallpaper: Markets download = `outpaint.png` bytes; preview thumb may be cover-crop of same source (see manifest `preview_lineage`).

## Ledger

- `design/official-crews/cost-ledger.json` — `total_actual_provider_usd` **2.010796**, `within_ceiling` true.
- Stop flags for photo / illustrated / wallpaper / snow / knowledge are **historical cleared** with `executable: true` where published; prior fail reasons retained in `prior_fail` / notes (audit trail kept).

## Remaining blockers

1. **No 13th official Crew** — not inventable without domain/catalog evidence.
2. Prefer landscape / rights-clear sources for Snow (likeness photos historically moderation-fail).

Emergency rollback: Catalog `executable:false`.

## Verification (remediation pass, 2026-08-02)

| Check | Result |
|-------|--------|
| Focused vitest (markets order, crewRunInput×12, sample preview/marketing, ledger invariants, provenance, contract/roster) | **PASS** |
| `npm test` | **750** tests / **132** files PASS |
| `apps/web` production build | **PASS** |
| Playwright Markets + nav (`markets-catalog.mock`, `nav-shell.mock`) | **8** PASS (12 cards; Snow live; Run input photo/video) |
| Playwright Task path (`assistant-api.mock`) | **6** PASS (Quote→Task capture / recovery) |
| Public asset dedupe | Deleted **14** byte-identical files; **≈19.1 MB** freed; large illustrated assets kept |
| Paid provider / commit / push / deploy | **None** this remediation |
