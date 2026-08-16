# 1.11.3 gates green — Code 2026-08-16

Status: local `main` ready to retry `bash scripts/release.sh 1.11.3`. Production still **1.11.2** until that script succeeds.

## Gates (2026-08-16 ~23:40 HKT)

- full vitest: **1449 passed**, 2 skipped, 222 files
- official crew lifecycle: **12/12**
- assistant official-tools: **9/9**

## What this commit fixes (on top of sheet/CAP `6e0bf2a` + `81d202e`)

1. Wallpaper T2I stays `graphic_designer` / image-only. `lockGoalsFromText` locks `壁紙|wallpaper` as `goals.image`, not illustrated PDF.
2. Document / still / I2V skeletons draft with **0 Crew-planning LLM** so wallpaper and shark-boat I2V do not die on `PLANNER_UNAVAILABLE`.
3. First free-form utterance reaches the planner. Skip-GLM only after a Grill `choice_id`.
4. I2V lock: `short video` / 短影片 is video, not crop/convert just because a `.jpg` path is named.
5. Test pins: qa-brief sample hash `716b601f…`; official PDF studio HK quote has no Gemini remap notice; execute tests set `MOCK_AI_PROVIDERS=1`.

## Not in this commit

- Chat/CTA/timing dirty tree (stashed as `wip-enhancement-dirty-before-22-fix`)
- `cost-ledger.json` / official count 12
- No force-push. No official `--live`. No cloud agents.

## Next

`bash scripts/release.sh 1.11.3` from a tree that is only sheet/CAP + these fixes + the version bump the script writes.
