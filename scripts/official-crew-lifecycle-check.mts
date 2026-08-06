#!/usr/bin/env npx tsx
/**
 * Official Crew lifecycle checker CLI — machine-readable JSON.
 * Usage:
 *   npx tsx scripts/official-crew-lifecycle-check.mts
 *   npx tsx scripts/official-crew-lifecycle-check.mts --crew=official.snow-scene-short
 */

import {
  checkAllOfficialCrews,
  checkCrew,
  summarizeReports,
} from '../worker/src/crew-lifecycle/index.ts';

const crewArg = process.argv.find((a) => a.startsWith('--crew='))?.slice('--crew='.length);

const reports = crewArg ? [checkCrew(crewArg)] : checkAllOfficialCrews();
const summary = summarizeReports(reports);

const out = {
  ok: summary.all_pass,
  summary,
  reports: reports.map((r) => ({
    crew_id: r.crew_id,
    overall: r.overall,
    markets_executable: r.markets_executable,
    stages: r.stages.map((s) => ({
      stage: s.stage,
      verdict: s.verdict,
      detail: s.detail,
    })),
  })),
};

process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
process.exit(summary.all_pass ? 0 : 1);
