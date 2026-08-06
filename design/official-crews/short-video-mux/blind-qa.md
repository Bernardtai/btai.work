# Independent blind QA — Short Video Mux (2026-08-02)

Reviewer: fresh-context review of **final** live_local artifact (no prior scores; no author notes used for scoring).

## Scope

- Input video: Idea-to-Video `concept.mp4` (silent H.264; rights-clear fictional)
- Input audio: `design/snow/music.mp3` → `platform/snow/music.mp3` (first-party platform BGM)
- Output: `muxed.mp4` SHA-256 `3d17f7d35dbc7ed8…` (exact downloadable)
- Poster: ffmpeg frame @0.5s from **exact** muxed MP4 (`video_frame_extract`)

## Media probes (heard / inspected)

- Streams: h264 video + aac audio; duration ≈5.0s; resolution 864×496
- Volume: mean ≈ −16.7 dB, max ≈ −2.1 dB (not clipping)
- A/V present; playable MP4; no black-frame / stub placeholder
- Product is **mux post-process only** — not generative Idea-to-Video

## Scores (1–5)

| Axis | Score |
|------|------:|
| A Honesty (mux-only / not Idea-to-Video / BGM only with audio track) | 5 |
| B Input MIME/magic + decode + duration/resolution | 5 |
| C Audio stream exists, volume sane, A/V sync | 5 |
| D Output playable; no re-encode damage / black frame | 5 |
| E Preview/poster lineage = exact downloadable MP4 | 4 |

- **avg:** 4.8  
- **min:** 4  
- **has_one:** false  
- **pass:** true  
- **executable:true allowed:** true  

## Notes

Output clearly has BGM (not silent). Markets caption must not say silent. Distinct from Idea-to-Video (no generative step). Platform BGM rights are first-party sample asset. Poster lineage binds to muxed hash.
