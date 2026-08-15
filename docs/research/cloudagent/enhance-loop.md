# Assistant enhance loop (PM)

> Owner: BTai main · Flow implements · QC scores  
> Date: 2026-08-15

btai.work is not one PDF path. The product is: **request → Grill (clear brief) → smart crew → fast download**, paid in Credits. Every cycle balances **cost, quality, speed** across worker families.

## Roster

| Role | Who | Does |
|------|-----|------|
| PM | BTai main | Suite, one bottleneck, N/credits calls |
| Flow | BTAI Flow | Grill / compile / execute / assembler |
| QC | BTAI QC | Time, topology, artifact, credits. No patches |

Grill default stays `glm-4.7-flash`.

## Cheap suite (default, every cycle)

1. Confirm `http://localhost:8787/v1/health`
2. Archive current reports into `docs/research/cloudagent/runs/`
3. `npx tsx scripts/grill-crew-bilingual-stability.mts`
4. `npx tsx scripts/dev-research-pdf-e2e.mts` (or assemble e2e if that is the bottleneck)
5. `npx tsx scripts/official-crew-lifecycle-check.mts`

## Live credit case (only if needed)

- Illustrated PDF: **N=2** for the loop (gate flips at 2). N=5 is a quality sample, not the default.
- One official execute (qa-polished-brief-pack). No `--full` video on a routine loop.

## Scorecard

Grill enough-to-start + locale · crew family/roles · step times · downloadable artifact · image N vs promise · no model leak · credits = real work.

## Baselines already kept

- 15:39 HKT partial 253498ms QC 6/10 (1 image, researcher timeout)
- 15:47 HKT fail 114528ms QC 6/10 (1 image)
- 16:03 HKT script pass 314807ms (5 images, 6 pages) — QC score pending
