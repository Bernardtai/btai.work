# Mobile Wallpaper + Outpaint Set — vertical slice (2026-08-02)

Crew `official.mobile-wallpaper-outpaint` — Seedream 2048 T2I → local 1024 downscale → **generative FLUX outpaint** → size pack.

## Gate results

| Step | Status | Evidence |
|------|--------|----------|
| Contract | PASS | `worker/src/catalog/wallpaper-outpaint-contract.ts` |
| Runtime readiness | PASS | designer + extender + converter `runtime_ready` |
| Quote | PASS | **37337 Credits ≈ USD 0.448**; hard_cap **0.55** ≥ est; projected max **2.0416** < 4.50 |
| Mock E2E | PASS | Quote→Task→4 PNG artifacts |
| Live (this slice) | **PASS** | Quote `6a0bbcde-…` Task `467d3ceb-…` |
| Provider | PASS | Seedream 2048 → local 1024 → FLUX extents (448/448/64/64) → size pack |
| Automated QA | PASS | All WP_A*/WP_B* checks; added_pixel_area **1,163,264** |
| Independent blind | PASS | avg **5.0** / min **5** / no 1s — `blind-qa.md` |
| Preview lineage | PASS | `image_thumbnail` from exact `outpaint.png` |
| Catalog publish | **PASS** | `executable:true`, featured_rank **7**, catalog `2026-08-02-official-markets-v7` |

## Artifacts / hashes

| File | SHA-256 (prefix) | Dims |
|------|------------------|------|
| wallpaper.png | `33992907…` | 1024×1024 |
| outpaint.png | `405d62c8…` | 1152×1920 |
| size-1080x1920.png | `944fa4d4…` | 1080×1920 |
| size-720x1280.png | `b23e0f20…` | 720×1280 |
| preview-thumb.jpg | `019389c8…` | 540×960 |

## Cost

- Actual provider: **USD 0.092**
- Ledger total: **USD 1.58365** (remaining ≈ **2.91635**, strict `< 4.50`)

## Prior slices (not this live)

1. FAIL NO_EXTENTS (oversized T2I)
2. FAIL invalidPixels (1024 below Seedream band) — code fixed; no silent retry

## Markets

Executable count **7**.
