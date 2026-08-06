# Snow wallpaper.png live attempt — FAIL_TECHNICAL (2026-08-02)

> Approved single paid landscape sample. **Did not replace** Markets PASS aurora sample.

## Preflight

| Item | Value |
|------|-------|
| Source | `design/official-crews/mobile-wallpaper-outpaint/wallpaper.png` |
| SHA-256 | `33992907d50755ca027f52a74e520803e1c9520fe5fa632c5bb2c7a281dde522` |
| Quote | 64639 Credits / est USD 0.775668 / hard_cap 0.90 |
| Prior ledger | 2.010796 |
| Worst cumulative | 2.910796 &lt; 4.50 |
| video_processor | healthy `http://127.0.0.1:8791` |

## Provider / wallet

| Item | Value |
|------|-------|
| Quote id | `11bebeb2-10e2-41f9-a15d-62902916c010` |
| Task id | `1a4f78df-84ea-4332-b8a5-1e4773c45da8` |
| Capture | **64639 Credits** (task completed with artifact) |
| Release | N/A (success path — Capture, not fail-release) |
| Actual provider USD | **0.3424626** |
| Cumulative ledger | **2.353259** (remaining ≈ 2.146741) |
| Retry | **None** |

## Technical gates

| Gate | Result |
|------|--------|
| MP4 ftyp / decodable | PASS |
| Duration 4–6s | PASS (5.0s) |
| 480p preset (height ≤540) | **FAIL** — **640×640** |
| Source vs first PSNR ≥15 | PASS (30.45) |
| End vs last PSNR ≥12 | PASS (27.31) |
| Motion (mean frame diff) | 8.34 (temporal change present) |
| Audio / BGM | has_audio (mux succeeded; VP healthy) |
| Face lock claim | false |

**Verdict: FAIL_TECHNICAL** (resolution preset). Human rubric avg 4.0 / min 3 (style drift illustration→photoreal) — publish still blocked by S_A3.

## Artifacts

- Staging (not Markets): `.scratch/snow-wallpaper-live-attempt-20260802/`
- Attempt MP4 SHA: `c1a48e57c91ea19cb85ca1ee1a7f672dedc9ddd60ac72abb0d7c75f064778d32`
- Published Markets sample restored: `470d3b18…63c0` (aurora PASS)

## Honesty

No face-lock. No automatic retry. Square 1024² source → square I2V is expected risk for 480p height preset; next approved attempt should use portrait landscape source (e.g. size-1080x1920) if product still wants 480p gate.
