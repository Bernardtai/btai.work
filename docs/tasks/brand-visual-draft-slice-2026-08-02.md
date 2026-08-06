# Brand Visual Draft — Official Launch slice (2026-08-02)

## Outcome

`official.brand-visual-draft` published to Markets with `executable:true`, `featured_rank: 6`.

## Contract (verified)

| Field | Value |
|-------|--------|
| Target user | Early-stage brands exploring visual directions |
| Outcome | Mood/palette/type direction + key visual draft + size crops |
| Inputs | brand keywords |
| Outputs | `brand-direction.md`, `key-visual.png`, `size-*.png` |
| Steps | writer → graphic_designer → image_converter |
| Quote ceiling | 4506 Credits ≈ USD 0.0541; hard_cap USD 0.12 |
| Safety/IP | draft/concept only; no trademark clearance / legal approval claims |
| Rollback | Catalog `executable:false` |

## Runtime

Writer (Gemini/Runware), Seedream T2I designer, local image_converter — all `runtime_ready`.

## Live sample

- Quote `120d0ae8-10d5-455e-ba76-88e84941da2c` / Task `9e049ec1-70ab-4d90-b167-54c316df07ae`
- Provider cost **USD 0.03509792**
- Key visual SHA-256 `aa1aeed404ebb9cf8beb17f622e914582da75ffc524da0fde786282e7094c1cc`
- Provenance: `design/official-crews/brand-visual-draft/manifest.json`
- Web: `/crew-samples/brand-visual-*`

## QA / blind review

- Automated QA: PASS (PNG magic, draft label, sizes, no provider leak, no fake metrics)
- Independent blind ([Blind Brand Visual QA](a042ef63-455a-43b2-a0fd-7175b2d3e879)): avg **4.83**, min **4**, pass true

## Ledger

Batch total after this crew: **USD 1.45965** (remaining under USD 4.50 ≈ **3.04035**). No retry / model swap.

## Markets

Sixth executable Official Crew; i18n copy stresses draft/concept honesty.
