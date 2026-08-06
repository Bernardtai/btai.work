# Photo Restyle → Size Pack — Official Launch slice (2026-08-02)

## Outcome

`official.photo-restyle-size-pack` published to Markets with `executable:true`, `featured_rank: 6`.

Catalog version: `2026-08-02-official-markets-v6`.

## Why this is not a silent retry

Prior live failed with Riverflow `unsupportedParameter: negativePrompt` (USD 0). Pipeline removed `negativePrompt`. This run is a **new** Quote→Task live after that blocker fix, with a rights-clear people-free source (origami crane style-frame), not a re-attempt of the old IMG1 beach photo.

## Quote tech record (before spend)

| Field | Value |
|-------|--------|
| Credits | 3339 |
| est_platform_usd | 0.0401 |
| samples | 1 |
| hard_cap_usd | 0.15 (≥ est) |
| prior ledger | 1.47165 |
| projected if hard_cap | 1.6216 &lt; 4.50 |

## Live sample

- Quote `7108e9c2-f95a-46c3-88a8-d3535eb5db02` / Task `3689dfac-0fe0-454a-a180-500f738741f0`
- Provider cost **USD 0.02**
- Source: idea-to-video style-frame → `source.jpg` (no people / brands)
- Restyle SHA-256 (trimmed) `45617a8e2a781e6c…` (raw provider kept as `restyle.raw-provider.png`)
- Preview lineage: `image_thumbnail` from exact `restyle.png`
- Local post-process: `trimUniformBorder` then cover size pack (no second provider call)

## QA / blind review

- Auto QA: PASS after letterbox trim (dims/MIME/unique sizes/style MAD≈90)
- Independent blind (fresh context): avg **5.0**, min **5**, pass true (A–E all 5)
- First blind before trim failed D=2 (letterbox) → local converter fix, re-blind PASS

## Ledger

Batch total after this crew: **USD 1.49165** (remaining under 4.50 ≈ **3.00835**). No provider retry / model swap.

## Markets

Sixth executable Official Crew. Run input: image required (`crewRunInput`). Rollback: `executable:false`.
