# video_processor Worker runtime (ffmpeg Container)

Catalog Worker: `video_processor.utility.local` · route `tool.video_processor` · skill `skill.video.process`.

M2 Workers ffmpeg.wasm **failed** (`worker/src/media/m2-gate.md`). This directory is the Container runtime for that Worker — **not** a snow-only sidecar.

Snow / PDF Crews are **samples**; any Crew step that binds this Worker uses the same contract.

## Contract

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/health` | — | `{ ok: true, service: "video-processor" }` |
| POST | `/mux` | multipart: `video` (mp4), `audio` (mp3), optional `duration_sec` | `video/mp4` + probe headers |

Probe headers (required before `audio_mux_complete` / Capture):

- `X-Mux-Has-Video`: `1` / `0`
- `X-Mux-Has-Audio`: `1` / `0`
- `X-Mux-Duration`: seconds

ffmpeg argv is **fixed** inside the server (no caller-supplied shell). Video from input 0 only; audio from BGM input 1.

## Local end-to-end mux (no Runware, no CF Container)

```bash
# 1) Platform BGM on local R2 (Worker Task path reads audio_asset_ref)
npm run assets:seed:local
# → btai-work-v2-assets / platform/snow/music.mp3  ← design/snow/music.mp3

# 2) ffmpeg HTTP runtime (terminal A)
npm run video-processor:server
# listens :8791

# 3) Wire API Worker (`.dev.vars` — copy from `.dev.vars.example`)
VIDEO_PROCESSOR_HTTP_URL=http://127.0.0.1:8791

# 4) Smoke: fixture silent mp4 + BGM → muxed artifact (ffprobe video+audio)
npm run video-processor:smoke
# optional SkillRunner path (same runtime):
npm run video-processor:smoke -- --skill

# 5) Snow sample E2E gate (Task 11) — needs RUNWARE_API_KEY in `.dev.vars`
npm run snow:e2e:smoke              # prereq + fail-closed
npm run snow:e2e:smoke -- --live    # Quote→Runware→mux (real $)
```

Fixture video: `.scratch/video-smoke/seedance-mini-5s-1785259135331.mp4`  
Output: `.scratch/video-smoke/video-processor-muxed-smoke.mp4`

**Human Snow UI checklist：** seed → `video-processor:server` → `npm run dev` → web upload `design/snow/*.jpg` → TaskPage download。

`resolveVideoProcessBackend(env)` order:

1. `env.VIDEO_PROCESSOR` (Cloudflare Container DO) — production
2. `env.VIDEO_PROCESSOR_HTTP_URL` — local/dev (alias: deprecated `SNOW_MUX_HTTP_URL`)

## Platform BGM object key

| Source file | R2 key (`audio_asset_ref`) |
|-------------|----------------------------|
| `design/snow/music.mp3` | `platform/snow/music.mp3` |

Constant: `PLATFORM_ASSET_SNOW_BGM` in `worker/src/media/video-process-runtime.ts`.  
Catalog snow `audio_mux` step freezes the same key; other Crews pass their own `audio_asset_ref` / `audio_bytes`.

```bash
npm run assets:seed:local    # wrangler R2 --local
npm run assets:seed:remote   # production bucket
```

## Cloudflare Container (production — enable when ready)

**Not enabled in default `wrangler.jsonc`** so `npm run dev` needs no Docker. Class is ready:
`worker/src/containers/video-processor-container.ts` (`VideoProcessorContainer`).

Add to `wrangler.jsonc` (root and/or `env.production`), then export the class from `worker/src/index.ts`:

```ts
export { VideoProcessorContainer } from './containers/video-processor-container';
```

```jsonc
"containers": [{
  "class_name": "VideoProcessorContainer",
  "image": "./containers/video-processor/Dockerfile",
  "instance_type": "basic",
  "max_instances": 3
}],
"durable_objects": {
  "bindings": [{ "name": "VIDEO_PROCESSOR", "class_name": "VideoProcessorContainer" }]
},
"migrations": [{ "tag": "video-processor-v1", "new_sqlite_classes": ["VideoProcessorContainer"] }]
```

Prefer `env.VIDEO_PROCESSOR` over `VIDEO_PROCESSOR_HTTP_URL` (`resolveVideoProcessBackend`).

Rollback: unset binding + leave HTTP unset → SkillRunner returns `needs_container` / Task fails closed + Release.
