#!/usr/bin/env npx tsx
/**
 * Deterministic Assistant official-tools eval (no paid API).
 * Usage: npx tsx scripts/assistant-official-tools-eval.mts [--json]
 */

import {
  runOfficialToolsEval,
  formatScorecardMarkdown,
} from '../worker/src/assistant-eval/index.ts';

const asJson = process.argv.includes('--json');
const card = await runOfficialToolsEval();

if (asJson) {
  process.stdout.write(`${JSON.stringify(card, null, 2)}\n`);
} else {
  process.stdout.write(formatScorecardMarkdown(card));
}

process.exit(card.cases_fully_passed === card.case_count ? 0 : 1);
