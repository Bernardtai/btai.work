#!/usr/bin/env npx tsx
/**
 * Negative CLI: executable missing claimed SHA must FAIL (exit 1).
 */
import { checkCrew } from '../worker/src/crew-lifecycle/lifecycle-checker.ts';

const r = checkCrew('official.brand-visual-draft', {
  ctx: { force_missing_claimed_hashes: true },
});
const art = r.stages.find((s) => s.stage === 'artifact_envelope');
process.stdout.write(
  `${JSON.stringify({ overall: r.overall, artifact_envelope: art }, null, 2)}\n`,
);
process.exit(r.overall === 'PASS' ? 0 : 1);
