# Short Video Mux slice — 2026-08-02

> Slice note. **Current Markets count is 12** (catalog v12; Snow later published as featured_rank 12). Prefer `official-crew-research-pool-final-2026-08-02.md` for SSOT totals.

| Evidence | Detail |
|----------|--------|
| Catalog stub (pre) | `official.short-video-mux` · generative Seedance → `video_processor` · `executable:false` |
| Worker | `video_processor.utility.local` · now `runtime_ready:true` (HTTP ffmpeg / Container) |
| Honest MVP | User short MP4 + rights-clear audio (upload or `platform/snow/music.mp3`) → muxed MP4 |
| Remap | Dropped `video_generator` step — **not** Idea-to-Video duplicate |

## Gates

| Gate | Result | Notes |
|------|--------|-------|
| Contract | PASS | `short-video-mux-contract.ts` — mux-only |
| Runtime | PASS | Local `npm run video-processor:server` + host ffmpeg 8.x |
| Quote | PASS | 5 Credits (`tool.video_process.per_job`); provider USD 0 |
| E2E sample | PASS | Quote `b044324e-…` / Task `eef31de1-…` · live_local |
| Media probes | PASS | h264+aac · ~5s · max_vol −2.1 dB · has_audio |
| Preview lineage | PASS | `video_frame_extract` from exact muxed.mp4 |
| Blind QA | PASS | avg 4.8 / min 4 / no 1 |
| Publish | PASS | Markets **11** · catalog `2026-08-02-official-markets-v11` · featured_rank **11** |

## Fixtures / rights

- Video: `design/official-crews/idea-to-video-concept/concept.mp4` (rights-clear Idea sample; silent)
- Audio: `design/snow/music.mp3` → `platform/snow/music.mp3` (first-party platform BGM)

## Cost

- Provider USD **0** (local ffmpeg)
- Ledger total remains **1.654127** (`< 4.50`)

## Run input

`purpose: video_audio_mux` — required MP4, optional audio (else platform BGM). Not text brief / snow photo.
