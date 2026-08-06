# Snow Scene — aurora infra-fixed slice (2026-08-02)

## Infrastructure root cause (prior slice)

Previous aurora attempt failed with `VIDEO_PROCESSOR_UNAVAILABLE` **before** Runware I2V because live registry hard-threw on unbound video_processor. Provider cost was **USD 0**; Credits released. Soft-resolve fix: unbound → `mux_deferred` (silent) without aborting I2V.

## Infra preflight (this slice)

| Check | Result |
|-------|--------|
| Port 8791 before start | nothing listening |
| Start | `npm run video-processor:server` |
| `GET /health` | `{"ok":true,"service":"video-processor"}` |
| HTTP mux smoke | PASS (h264+aac) |
| SkillRunner mux smoke | PASS |
| Soft-resolve regression | PASS (`runware.test.ts`) |

## Source

Same first-party aurora JPEG (`source-aurora-1080x1920.jpg`, SHA `94010325…`). Not a retry of moderation-fail photos.

## Quote → Task (single I2V)

| Field | Value |
|-------|-------|
| Quote | `0411e3fd-c74a-4d88-a82e-eb85a0218086` |
| Task | `7b0b44fc-143f-4611-868b-d925dd46970c` |
| Credits / hard_cap | 64639 / USD 0.90 |
| actual_provider_usd | **0.3566688** |
| mux_deferred | **false** (BGM present) |
| Resolution / duration | 496×864 · 5.0s |

## Quality (remeasured on same artifact)

Initial AUTO_FAIL was **measurement bug** (unscaled PSNR + last-frame seek past EOF). Remeasured without second I2V:

| Gate | Value |
|------|-------|
| PSNR source↔first (scaled) | **29.30** ≥15 |
| PSNR end↔last (scaled) | **20.99** ≥12 |
| mean frame-diff | **7.37** |
| Audio | aac present |
| Blind avg / min | **4.8 / 4** (no 1) |
| Verdict | **PASS** → `executable:true` |

## Publish

- Catalog `2026-08-02-official-markets-v12`
- Markets featured_rank **12**
- Preview/poster = exact downloadable MP4 hash `470d3b18…`

## Ledger

Total **USD 2.010796** (`< 4.50`).
