#!/usr/bin/env npx tsx
/**
 * Brand Visual Draft — Quote tech record → single live sample (no retry).
 *
 * Usage:
 *   npx tsx scripts/brand-visual-sample.mts --quote-only
 *   npx tsx scripts/brand-visual-sample.mts --live
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBrandVisualQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { OFFICIAL_BRAND_VISUAL_CREW_ID } from '../worker/src/catalog/brand-visual-contract.ts';
import { isPng, decodePngRgba } from '../worker/src/skills/handlers/png-fit.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/brand-visual-draft');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.12;
const BRAND_BRIEF =
  'Fictional brand: Harbor Loom — small-batch woven home goods. Mood: coastal calm, linen texture, soft indigo. Audience: mindful home shoppers exploring a visual direction. Constraints: draft/concept only — no trademark clearance, no legal brand approval, no celebrity likeness.';

const args = new Set(process.argv.slice(2));
const quoteOnly = args.has('--quote-only');
const live = args.has('--live');

function loadEnvKey(name: string): string | undefined {
  if (process.env[name]?.trim()) return process.env[name]!.trim();
  for (const file of ['.dev.vars', '.env'] as const) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 0) continue;
      if (trimmed.slice(0, eq).trim() !== name) continue;
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (val) return val;
    }
  }
  return undefined;
}

function sha256(bytes: Uint8Array | Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function loadPriorSpent(): number {
  if (!existsSync(COST_LEDGER)) return 1.424552;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
  };
  return typeof body.total_actual_provider_usd === 'number'
    ? body.total_actual_provider_usd
    : 1.424552;
}

function appendLedger(entry: Record<string, unknown>) {
  const prior = existsSync(COST_LEDGER)
    ? (JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
        entries: Array<Record<string, unknown>>;
        batch_ceiling_usd: number;
      })
    : { entries: [], batch_ceiling_usd: BATCH_USD_CEILING };
  prior.entries.push(entry);
  const total = prior.entries.reduce(
    (s, row) => s + (typeof row.actual_provider_usd === 'number' ? row.actual_provider_usd : 0),
    0,
  );
  writeFileSync(
    COST_LEDGER,
    JSON.stringify(
      {
        ...prior,
        rule: 'strict_lt_4.50_actual_provider_usd',
        updated_at: new Date().toISOString(),
        total_actual_provider_usd: +total.toFixed(6),
        remaining_usd_strict_lt: +(BATCH_USD_CEILING - total).toFixed(6),
        within_ceiling: total < BATCH_USD_CEILING,
        next_planned: {
          crew: 'official.research-brief',
          note: String(entry.status),
          paid_api: false,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number) {
  const q = computeBrandVisualQuote({ text: BRAND_BRIEF });
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_BRAND_VISUAL_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd: +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(4),
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(4),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    note: 'TECH RECORD before any paid provider call; no retry; draft/concept honesty required',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[brand-visual] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

async function autoQa(direction: string, keyVisual: Uint8Array, sizes: Record<string, Uint8Array>) {
  const checks: Record<string, boolean> = {
    BV_A1_direction_draft_label: /draft|concept/i.test(direction),
    BV_A2_direction_sections:
      /##\s*Mood/i.test(direction) &&
      /##\s*Palette/i.test(direction) &&
      /##\s*Type/i.test(direction) &&
      /##\s*Key visual/i.test(direction),
    BV_A3_no_legal_claim: !/\b(has|with|provides|includes|grants|completed)\b.{0,40}\b(trademark clearance|legal approval|registered trademark)\b/i.test(
      direction,
    ) && !/\bfull (VI|identity) system (delivered|included|complete)\b/i.test(direction),
    BV_A4_key_png: isPng(keyVisual),
    BV_A5_no_provider_leak: !/openrouter|runware|seedream|gemini|deepseek/i.test(direction),
    BV_A6_no_fake_metrics: !/\d+(\.\d+)?[kKmM]?\+?\s*(followers|likes|views|rating)/i.test(direction),
    BV_A7_sizes_present:
      Boolean(sizes['size-1080x1080.png']) &&
      Boolean(sizes['size-1080x1920.png']) &&
      Boolean(sizes['size-1920x1080.png']),
  };

  try {
    const decoded = await decodePngRgba(keyVisual);
    checks.BV_A8_key_pixels = decoded.width >= 512 && decoded.height >= 512;
  } catch {
    checks.BV_A8_key_pixels = false;
  }

  for (const [name, bytes] of Object.entries(sizes)) {
    checks[`BV_PNG_${name}`] = isPng(bytes) && bytes.byteLength > 100;
  }

  return { checks, pass: Object.values(checks).every(Boolean) };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });
  const spent = loadPriorSpent();
  const { q, record } = writeQuoteTechRecord(spent);

  if (!record.within_batch_if_hard_cap) {
    console.error('STOP: hard cap would breach batch ceiling');
    process.exit(2);
  }
  if (quoteOnly || !live) {
    console.log('Quote-only complete. Re-run with --live to spend.');
    process.exit(0);
  }

  const runware = loadEnvKey('RUNWARE_API_KEY');
  const openrouter = loadEnvKey('OPENROUTER_API_KEY');
  if (!runware) {
    console.error('LIVE BLOCKED: need RUNWARE_API_KEY for Seedream T2I');
    process.exit(2);
  }

  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    RUNWARE_API_KEY: runware,
    ...(openrouter ? { OPENROUTER_API_KEY: openrouter } : {}),
  });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  process.env.BTAI_SAMPLE_SPENT_USD = String(spent);
  process.env.BTAI_BRAND_VISUAL_HARD_CAP_USD = String(HARD_CAP_USD);

  const draftCat = await getDraftCatalog(db, { environment: 'test' });
  const crew = draftCat.payload.crews.find((c) => c.id === OFFICIAL_BRAND_VISUAL_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  crew.steps = [
    { step_order: 1, worker_id: 'writer.mid.gemini-3.5-flash-lite' },
    { step_order: 2, worker_id: 'graphic_designer.junior.seedream-5.0-lite' },
    { step_order: 3, worker_id: 'image_converter.utility.local' },
  ];
  await replaceDraftCatalog(db, draftCat.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral brand-visual live sample');

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_BRAND_VISUAL_CREW_ID,
    { text: BRAND_BRIEF },
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(
    `[brand-visual] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} hard_cap=${HARD_CAP_USD}`,
  );

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: BRAND_BRIEF });
  await getInlineTaskQueue().drain();
  const finalTask = (await getTask(db, 'test-user-1', task.id)) ?? task;

  if (finalTask.status !== 'succeeded') {
    const fail = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.failed' LIMIT 1`,
      )
      .bind(finalTask.id)
      .first<{ payload_json: string }>();
    const err = fail?.payload_json || finalTask.status;
    writeFileSync(
      join(OUT, 'manifest.json'),
      JSON.stringify(
        {
          crew_id: OFFICIAL_BRAND_VISUAL_CREW_ID,
          quote_id: quote.id,
          task_id: finalTask.id,
          status: 'FAIL',
          error: err,
          mock_or_live: 'live',
          no_retry: true,
        },
        null,
        2,
      ) + '\n',
    );
    appendLedger({
      id: `brand-visual-${new Date().toISOString()}`,
      crew: OFFICIAL_BRAND_VISUAL_CREW_ID,
      at: new Date().toISOString(),
      quote_credits: q.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: 0,
      quote_id: quote.id,
      task_id: finalTask.id,
      status: 'FAIL',
      error: err,
      note: 'No retry per Launch Standard',
    });
    console.error('[brand-visual] FAIL', err);
    process.exit(1);
  }

  const succeeded = await db
    .prepare(
      `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
    )
    .bind(finalTask.id)
    .first<{ payload_json: string }>();
  const payload = succeeded?.payload_json
    ? (JSON.parse(succeeded.payload_json) as { provider_cost_usd?: number })
    : {};
  const cost = typeof payload.provider_cost_usd === 'number' ? payload.provider_cost_usd : 0;
  if (cost > HARD_CAP_USD) throw new Error(`HARD_CAP_EXCEEDED:${cost}`);

  const arts = await db
    .prepare(
      `SELECT a.artifact_type, v.object_key
       FROM artifacts a
       INNER JOIN artifact_versions v ON v.artifact_id = a.id
       WHERE a.task_id = ?
       ORDER BY a.created_at ASC`,
    )
    .bind(finalTask.id)
    .all<{ artifact_type: string; object_key: string }>();

  let directionMd = '';
  let keyVisual: Uint8Array | null = null;
  const sizes: Record<string, Uint8Array> = {};
  const hashes: Record<string, string> = {};

  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const buf = new Uint8Array(await obj.arrayBuffer());
    const name = row.object_key.split('/').pop() || 'artifact';
    writeFileSync(join(OUT, name), buf);
    hashes[name] = sha256(buf);
    if (name === 'brand-direction.md') directionMd = new TextDecoder().decode(buf);
    if (name === 'key-visual.png') keyVisual = buf;
    if (name.startsWith('size-') && name.endsWith('.png')) sizes[name] = buf;
  }

  if (!directionMd || !keyVisual) throw new Error('BRAND_VISUAL_ARTIFACTS_MISSING');
  const qa = await autoQa(directionMd, keyVisual, sizes);

  copyFileSync(join(OUT, 'key-visual.png'), join(WEB_SAMPLES, 'brand-visual-key.png'));
  copyFileSync(join(OUT, 'brand-direction.md'), join(WEB_SAMPLES, 'brand-visual-direction.md'));
  for (const name of Object.keys(sizes)) {
    copyFileSync(join(OUT, name), join(WEB_SAMPLES, `brand-visual-${name}`));
  }
  copyFileSync(join(OUT, 'key-visual.png'), join(WEB_SAMPLES, 'brand-visual-preview.png'));
  copyFileSync(join(OUT, 'key-visual.png'), join(WEB_SAMPLES, 'brand-visual-key.png'));

  const manifest = {
    crew_id: OFFICIAL_BRAND_VISUAL_CREW_ID,
    crew_version: 'v1.0',
    generated_at: new Date().toISOString(),
    input_rights_note: 'Fictional Harbor Loom brand — no third-party IP.',
    prompt_summary: BRAND_BRIEF.slice(0, 160),
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live',
    artifacts: [
      'design/official-crews/brand-visual-draft/brand-direction.md',
      'design/official-crews/brand-visual-draft/key-visual.png',
      'design/official-crews/brand-visual-draft/size-1080x1080.png',
      'design/official-crews/brand-visual-draft/size-1080x1920.png',
      'design/official-crews/brand-visual-draft/size-1920x1080.png',
    ],
    hashes,
    quality: {
      ...qa.checks,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/brand-visual-key.png',
      '/crew-samples/brand-visual-direction.md',
      '/crew-samples/brand-visual-preview.png',
      '/crew-samples/brand-visual-key.png',
    ],
    ui_replaced: false,
    no_retry: true,
    honesty: 'draft_concept_only',
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `brand-visual-${new Date().toISOString()}`,
    crew: OFFICIAL_BRAND_VISUAL_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Writer+Seedream+size pack; no retry; publish only after independent review',
  });

  console.log('[brand-visual] cost_usd=', cost, 'qa=', qa);
  console.log('[brand-visual] sha256 key=', hashes['key-visual.png']);
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
