# Snow Scene — aurora landscape slice (2026-08-02)

> Historical pre-I2V infra FAIL. **Superseded** by `snow-aurora-infra-fixed-2026-08-02.md` (PASS).

## Intent

New risk-minimized vertical slice — **not** a retry of prior `design/snow/*` photo moderation fails.

## Source selection

| Field | Value |
|-------|-------|
| Chosen | `design/official-crews/snow-scene-short/source-aurora-1080x1920.jpg` |
| Derived from | first-party `mobile-wallpaper-outpaint/size-1080x1920.png` (fictional aurora) |
| Why | No people / minors / brands; abstract winter landscape; rights-clear platform sample |
| Avoided | All `design/snow/*.jpg` (contain people/minors); prior FAIL `IMG20260626160103` / `IMG20260717095318` |

Provenance: `design/official-crews/snow-scene-short/source-provenance.json`

## Quote tech (pre-call)

| Field | Value |
|-------|-------|
| Credits | 64639 |
| est platform USD | 0.775668 |
| hard_cap USD | 0.90 (≥ est) |
| samples | 1 · 480p · 4–6s |
| prior ledger | 1.654127 |
| projected if hard_cap | **2.554127** `< 4.50` |

## Live result (single shot — no retry)

| Field | Value |
|-------|-------|
| Quote | `6cc7c176-8cfe-4c5e-a845-121b50abdf27` |
| Task | `edeceb5d-df5c-4328-a113-6f67a0191ce8` |
| Status | **FAIL_PROVIDER** |
| Error | `VIDEO_PROCESSOR_UNAVAILABLE` — threw in live registry **before** Runware I2V |
| Runware called | **No** |
| actual_provider_usd | **0** (corrected; no AI spend) |
| Reserved | **Released** |
| Second call | **Forbidden** for this aurora slice |

## Product fix after fail

`createLiveProviderRegistry.runSnowScene` now soft-resolves video_processor: unbound → `undefined` so SkillRunner can `mux_deferred` instead of aborting pre-I2V. Does **not** authorize a second paid sample.

## Publish

**Snow remains `executable:false`.** No MP4 / no quality gates / no Markets uplist.

## Ledger

Total still **USD 1.654127** (`< 4.50`).
