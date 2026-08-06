# Official Crew Dev Checklist (agent session)

Use with `CONTEXT.md` + ADR-0011/0012 + Launch Standard.

## Before coding a new / changed official Crew

1. Read contract projection: `projectCrewDefinition(id)` / existing `*-contract.ts`
2. Confirm **input_mode** in `OFFICIAL_CREW_INPUT_MODES` (never guess from id substrings)
3. List **provider constraints** → adapters (pixels / negativePrompt / extents / video_processor)
4. Quote ceiling known; `createQuote` still rejects `executable:false`
5. Scaffold if new: `npx tsx scripts/official-crew-scaffold.mts --id=official.…` (stays non-executable)

## Before `executable:true`

```bash
npx tsx scripts/official-crew-lifecycle-check.mts --crew=official.…
# overall must PASS
npx vitest run worker/src/crew-lifecycle
```

Preview lineage exact; no `html_marketing_restyle` as screenshot; semantic gates; blind review; ledger unchanged unless approved sample.

## After Assistant / planner changes

```bash
npx tsx scripts/assistant-official-tools-eval.mts
# compare pass rate / failure_taxonomy — evidence only
```

## On live failure

1. Classify: contract | input | preflight | provider | artifact | semantic | preview | publish  
2. Add fixture under `design/official-crews/incident-fixtures/` (no secrets)  
3. Red test first → fix adapter/contract → green  
4. Optionally add Assistant eval case  

## Rollback

Catalog `executable:false` (draft→publish). No silent paid retry.
