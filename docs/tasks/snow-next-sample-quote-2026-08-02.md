# Snow Scene — next single paid sample Quote (no paid call this round)

> **Status:** Quote / candidate package only — **NOT EXECUTED**.  
> Current Markets Snow is already **live PASS** (aurora + BGM, catalog v12). This doc prepares the *next* optional sample if product wants a second landscape run.  
> Machine-readable: `design/official-crews/snow-scene-short/next-sample-quote.json`

**Date:** 2026-08-02 (phase-1 refresh)  
**This worker run paid spend:** **USD 0**  
**Batch remaining under USD 4.50:** **≈ 2.489204** (ledger total **2.010796**)

## Do not use `design/snow/*` for the next paid sample

| Path | Why blocked |
|------|-------------|
| `design/snow/*` (all owned photos) | People / minors / likeness — multiple `invalidProviderContent` FAILs |
| `IMG20260717095318.jpg` / `IMG20260626160103.jpg` / `alternate.jpg` | Historical moderation FAIL / likeness — **no paid retry** |
| `seedream-50-pro-86dfa286.jpg` | Contains a person — higher moderation risk |

Historical quote notes that recommended v5 people photos are **superseded** by aurora landscape policy.

## Recommended next candidate (rights-clear, no people)

| Field | Value |
|-------|-------|
| Path | `design/official-crews/mobile-wallpaper-outpaint/wallpaper.png` |
| SHA-256 | `33992907d50755ca027f52a74e520803e1c9520fe5fa632c5bb2c7a281dde522` |
| Size | 1024×1024 |
| Why | First-party aurora base; no people/brands; **different** crop from already-published `size-1080x1920` → `source-aurora-1080x1920.jpg` |
| Prep | Convert to JPEG if I2V requires; record provenance (do not claim new rights) |

**Alternates:** `size-720x1280.png` (same family); origami `idea-to-video-concept/style-frame.png` only if aurora family exhausted (weaker snow fit).

## Exact Quote for ONE 480p sample (no auto-retry, no model swap, no multi-seed)

From `computeSnowQuote()` (local, unpaid):

| Item | Value |
|------|-------|
| Samples | **1** |
| Resolution | **480p** |
| Duration target | 4–6s (catalog default 5) |
| estimated_credits | **64639** |
| max_reserved_credits | **64639** |
| Platform USD map (1e6 Credits ≈ USD 12) | **≈ USD 0.7757** |
| Hard cost cap | **≤ USD 0.90** |
| Line items | 視覺分析 2634 · 終場景圖 12000 · 首尾幀 I2V 50000 · mux 5 |
| Face lock | **forbidden claim** |

## Pre-flight

- [x] Landscape candidate selected + rights note
- [x] Quote math via `computeSnowQuote` (no provider call)
- [x] Blocked likeness sources documented
- [ ] Parent/human approval of this Quote before live
- [ ] Live: single paid call only after approval — **not this session**

## Blockers

1. Needs explicit human approval before any provider spend.  
2. If mux unbound at run time → silent/`mux_deferred` honesty in UI (current published sample has audio).  
3. Do not treat this package as permission to spend.
