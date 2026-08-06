# M2 gate — skill.video.process on Workers CPU (FAILED)

**Date:** 2026-07-29  
**Verdict:** **FAIL** → `video_processor.utility.local` runs on Container / HTTP ffmpeg.

## Context

Mux is **not** a snow-only post-process. Catalog already defines:

- Worker `video_processor.utility.local`
- Route `tool.video_processor`
- Skill `skill.video.process`
- Rate card `tool.video_process.per_job`

Snow sample Crew’s `audio_mux` internal step binds that route; Edit Crew / `official.short-video-mux` use the same Worker.

## Pre-declared limits

| Metric | Pass threshold | Finding |
|--------|----------------|---------|
| ffmpeg.wasm in Worker | Present + runnable | **Absent** |
| Bundle size | Within Worker limits | ffmpeg.wasm ≫ limit |
| AAC encode + remux | Fit isolate CPU/memory | Not viable without native ffmpeg |

## Chosen path

- SkillRunner handler executes `operation=mux_audio` when host binds `videoProcess` runtime.
- Runtime = `containers/video-processor` **or** `VIDEO_PROCESSOR_HTTP_URL` local server.
- Success only after probe confirms video + audio tracks; bills `job_count` via frozen R-card.

```bash
# Platform BGM on local R2 (Worker Task path)
npm run assets:seed:local

# HTTP runtime + smoke (fixture mp4, no Runware)
npm run video-processor:server
# other terminal:
VIDEO_PROCESSOR_HTTP_URL=http://127.0.0.1:8791 npm run video-processor:smoke -- --skill
```

See `containers/video-processor/README.md` for Container wrangler bind (production).
