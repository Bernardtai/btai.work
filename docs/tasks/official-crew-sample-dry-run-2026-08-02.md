# Official Crew sample dry-run — cost ceiling report

> Historical dry-run. **Superseded** current-state: Markets **12** executable, catalog `2026-08-02-official-markets-v12`. See `official-crew-research-pool-final-2026-08-02.md`.

**Date:** 2026-08-02  
**Status:** Dry-run / Quote ceiling only — **no live provider calls executed**  
**Catalog version:** `2026-08-02-official-markets-v1`

## Scope

Generate rights-safe sample posters/artifacts for Markets cards for:

1. `official.snow-scene-short`
2. `official.structured-pdf-studio` (Editable Business Proposal Studio)
3. `official.idea-to-video-concept`

Per plan: obtain explicit approval of USD/Credits ceiling **before** any paid Runware / OpenRouter call.

## Method

- Pricing from published catalog rate cards + `computeQuote` / mock Quote path.
- Snow reference ceiling from existing R-card snow billable steps (prototype notes ~64,639 Credits).
- Proposal / idea estimates from `computePdfQuote` / `computeIdeaToVideoQuote` display math (Quote remains truth at runtime).
- USD uses platform `USD_PER_CREDIT` top-up mapping for **order-of-magnitude only** (not live FX). Reference: 1,000,000 Credits ≈ USD 12 → **1 Credit ≈ USD 0.000012**.

## Ceiling table (do not exceed without re-approval)

| Crew | Planned paid calls | Est. Credits (display) | Max reserve (display) | Approx USD ceiling | Notes |
|------|--------------------|------------------------|-----------------------|--------------------|-------|
| Snow Scene Short | Vision + T2I end-frame + I2V (+ optional mux) | ~64,639 | frozen R-card ceiling | ~USD 0.78 | Use `design/snow/` owned JPG; no face-lock claim |
| Idea-to-Video | Research + writer + 1× T2I + 1× I2V 5s | ~R-card sum (style `image.junior` + 5× `video.mid`) | estimate + style/I2V buffer | ~USD 1.0–1.5 | Single style-frame → one 5s clip; not multi-shot |
| Editable Proposal | Writer + designer × sections + DOCX assemble | R-card `image.junior` × sections + assemble job | writer + 8× image ceiling | ~USD 0.5–1.5 | Primary artifact DOCX; PDF reference not yet emitted |

**Batch ceiling (all three, one sample each):** ≤ **~USD 4.50** / ≤ **~350,000 Credits** (rounded up for buffer).

## Blockers before live sample generation

1. **Explicit human approval** of the batch ceiling above.
2. `video_processor.utility.local` is **not** `runtime_ready` — snow BGM mux may `mux_deferred`; sample may be silent MP4 unless Container/`VIDEO_PROCESSOR_URL` bound and smoke-tested.
3. Markets currently ships **scaffold previews** (`is_scaffold: true`) — do not claim scaffolds are live generations.
4. No biometric / face-lock guarantee; snow QA = PSNR + human rubric only.

## Dry-run commands (local, mock OK)

```bash
# Quote math / unit tests (no paid API)
npx vitest run worker/src/pricing/pricing.test.ts worker/src/catalog/official-crew-contract.test.ts

# Optional: local Quote against mock providers (requires local wrangler + session)
# Do NOT set live API keys for this dry-run step.
```

## Decision required

Reply with approval of the **≤ USD 4.50** batch ceiling (or a lower cap) before any live sample generation job is run.
