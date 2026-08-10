# Media Baseline — P0-A / P0-I

## What

A one-shot script (`scripts/media-baseline.mts`) that measures latency, failure codes, Credits consumed, and release behavior across the three core media crews:

| Crew | ID | Status |
|------|----|--------|
| idea-to-video | `official.idea-to-video-concept` | Pilot |
| snow-scene-short | `official.snow-scene-short` | Legacy |
| photo-restyle-size-pack | `official.photo-restyle-size-pack` | Legacy |

## Acceptance Template

Each baseline run produces `btai/Research/media-baseline-YYYYMMDD.md` with this 3-row table:

| Crew | Latency (s) | Failure Code | Credits | Release Behavior |
|------|-------------|--------------|---------|------------------|
| idea-to-video | TBD | TBD | TBD | TBD |
| snow-scene-short | TBD | TBD | TBD | TBD |
| photo-restyle | TBD | TBD | TBD | TBD |

**No numbers are fabricated.**  Template rows start as `TBD` and are filled only when
a live run succeeds with staging Credits.

## How to Run

```bash
# Dry-run (default): writes the template header + placeholder rows. Safe for CI.
npx tsx scripts/media-baseline.mts

# Live run: needs valid staging env + Credits. Requires RUNWARE_API_KEY,
# VideoProcessEnv bindings, and staging Credits balance.
npx tsx scripts/media-baseline.mts --run
```

### npm script

```bash
npm run media:baseline       # dry-run template
npm run media:baseline -- --run   # live run
```

## Acceptance Criteria

1. **idea-to-video-concept** — completes with latency < 180s, no 5xx/fatal failure, Credits consumed matches published rate.
2. **snow-scene-short** — completes with latency < 300s, graceful degradation on provider timeouts, Credits consumed matches published rate.
3. **photo-restyle-size-pack** — completes with latency < 120s, correct aspect-ratio output, Credits consumed matches published rate.

All three rows must be filled (no TBD) for a baseline to be considered complete.

## Provider Telemetry

The script complements the provider-level telemetry system (`worker/src/telemetry/provider-events.ts`) that emits structured events for:

- **HTTP 429** — rate limit hits on Runware and OpenRouter
- **HTTP 5xx** — server errors (especially 503)
- **POLL_TIMEOUT** — poll loop exhausted (Runware async tasks)
- **MEDIA_STEP** — media dispatch events

Counters are in-memory (env-scoped) with no external dependencies. No user data, API keys, or PII is emitted.
