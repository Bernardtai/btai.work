/**
 * Media baseline script — records latency/failure/Credits/release-behavior
 * across the three media crews: official.idea-to-video-concept,
 * official.snow-scene-short (legacy), official.photo-restyle-size-pack (legacy).
 *
 * Usage:
 *   npx tsx scripts/media-baseline.mts                  # dry-run → writes template
 *   npx tsx scripts/media-baseline.mts --run             # live run (needs staging Credits)
 *
 * This script is gated behind --run so CI never triggers paid calls.
 * It produces btai/Research/media-baseline-YYYYMMDD.md.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUTPUT_DIR = resolve(ROOT, 'btai', 'Research');

function todayTag(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

function outputPath(): string {
  return resolve(OUTPUT_DIR, `media-baseline-${todayTag()}.md`);
}

const CREWS = [
  { id: 'official.idea-to-video-concept', label: 'idea-to-video' },
  { id: 'official.snow-scene-short', label: 'snow-scene-short' },
  { id: 'official.photo-restyle-size-pack', label: 'photo-restyle' },
];

function writeTemplate(): string {
  const path = outputPath();
  const header = `# Media Baseline — ${todayTag()}

| Crew | Latency (s) | Failure Code | Credits | Release Behavior |
|------|-------------|--------------|---------|------------------|
`;
  const rows = CREWS.map(
    (c) => `| ${c.label} | TBD | TBD | TBD | TBD |`,
  ).join('\n');

  const content = `${header}${rows}

> **This is a template placeholder.**  No latency or failure numbers are fabricated.
> Run with \`--run\` when staging Credits are available to fill real values.

## How to run

\`\`\`bash
# Dry-run: writes this template only (safe for CI)
npx tsx scripts/media-baseline.mts

# Live run: needs valid staging env + Credits
npx tsx scripts/media-baseline.mts --run
\`\`\`

## Acceptance criteria

1. **idea-to-video-concept** — completes with latency < 180s, no 5xx/fatal failure, Credits consumed matches published rate.
2. **snow-scene-short** — completes with latency < 300s, graceful degradation on provider timeouts, Credits consumed matches published rate.
3. **photo-restyle-size-pack** — completes with latency < 120s, correct aspect-ratio output, Credits consumed matches published rate.

All three rows must be filled (no TBD) for a baseline to be considered complete.
`;

  writeFileSync(path, content, 'utf-8');
  return path;
}

async function runLive(): Promise<string> {
  // Live execution would wire through the crew execution harness.
  // Stubbed here — real implementation needs:
  //   1. Create a chat session with the crew
  //   2. Trigger the generation Workflow
  //   3. Poll until completion
  //   4. Record latency, failure code, Credits
  //
  // For now we emit the template with a note that live execution requires
  // staging env bindings (VideoProcessEnv, RUNWARE_API_KEY, etc.)
  const path = outputPath();
  const content = `# Media Baseline — ${todayTag()}

| Crew | Latency (s) | Failure Code | Credits | Release Behavior |
|------|-------------|--------------|---------|------------------|
| idea-to-video | TBD — live run stub | — | — | — |
| snow-scene-short | TBD — live run stub | — | — | — |
| photo-restyle | TBD — live run stub | — | — | — |

> **Live run not implemented in this script.**  Requires staging Credits,
> RUNWARE_API_KEY, and VideoProcessEnv bindings.  Use the existing sample
> scripts (\`scripts/snow-e2e-smoke.mts\`, \`scripts/photo-restyle-sample.mts\`)
> as a starting point for manual runs.
`;
  writeFileSync(path, content, 'utf-8');
  return path;
}

// --- main ---
const runFlag = process.argv.includes('--run');

if (runFlag) {
  console.log('⚠️  Live mode requested — writing placeholder (live harness not wired)');
  const path = await runLive();
  console.log(`Output: ${path}`);
} else {
  const path = writeTemplate();
  console.log(`Template written: ${path}`);
}
