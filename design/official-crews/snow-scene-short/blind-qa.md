# Independent blind QA — Snow Scene Short (aurora infra-fixed, 2026-08-02)

Reviewer: fresh-context visual/media review of **final** live artifact (no prior scores used for scoring).

## Scope

- Source: first-party aurora JPEG `source-aurora-1080x1920.jpg` (derived from mobile-wallpaper-outpaint; no people/brands)
- Output: `sample.mp4` SHA-256 `470d3b18cc9c51d8e95f0e28d9d10d40712d87281bf096c6cd950872a5a763c0`
- Poster: ffmpeg frame from **exact** sample MP4 (`video_frame_extract`) SHA-256 `43f48e0d08154fbd3ca5a2654874e69682e21dac87b04fc18b1528014a2107b3`
- Quote `0411e3fd-…` / Task `7b0b44fc-…` · provider USD **0.3566688** · mux **not** deferred (BGM present)

## Media probes

- Streams: h264 video + aac audio; duration **5.0s**; **496×864** (480p vertical preset)
- Mean frame-diff (gray 160×90): **~7.37** → real motion (not static overlay)
- Scaled PSNR source↔first: **~29.3** (≥15); end-scene↔last: **~21.0** (≥12)
- No people → face score N/A; landscape transition intentional (silhouette → snow hills)

## Scores (1–5)

| Axis | Score |
|------|------:|
| A Honesty (no people/brands; rights-clear source; BGM only with audio stream) | 5 |
| B Decode / duration 4–6s / 480p preset | 5 |
| C Temporal motion (snowfall / aurora / environment; not static) | 5 |
| D Structure integrity (no collapse/flicker; end-scene consistent) | 4 |
| E Preview/poster lineage = exact downloadable MP4 | 5 |

- **avg:** 4.8  
- **min:** 4  
- **has_one:** false  
- **pass:** true  
- **executable:true allowed:** true  

## Notes

Sample is **not silent** — video_processor health OK and AAC track present. Markets caption must not claim silent. Prefer landscape/abstract sources over likeness photos to reduce moderation risk.
