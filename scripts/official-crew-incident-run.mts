#!/usr/bin/env npx tsx
/**
 * Incident fixture runner.
 *
 * Exit semantics (CI default):
 * - Any unfixed/open incident → exit 1
 * - Fixed regression whose guard failed → exit 1
 * - `--allow-open`: exploration mode — exit 0 even with open incidents,
 *   but JSON still marks has_open / open[]. Fixed regression failure still exit 1.
 *
 * Usage:
 *   npm run crew:incident-run
 *   npm run crew:incident-run -- --allow-open
 */
import {
  runIncidentFixtures,
  loadIncidentFixtures,
} from '../worker/src/crew-lifecycle/incident-registry.ts';

const allowOpen = process.argv.includes('--allow-open');
const fixtures = loadIncidentFixtures();
const result = runIncidentFixtures(fixtures, { allowOpen });
process.stdout.write(
  `${JSON.stringify({ allow_open: allowOpen, ...result }, null, 2)}\n`,
);
process.exit(result.ok ? 0 : 1);
