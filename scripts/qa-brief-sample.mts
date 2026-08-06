#!/usr/bin/env npx tsx
/**
 * QA-Polished Brief Pack — Quote tech record → single live sample (no retry).
 *
 * Usage:
 *   npx tsx scripts/qa-brief-sample.mts --quote-only
 *   npx tsx scripts/qa-brief-sample.mts --live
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
import { computeQaBriefQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { OFFICIAL_QA_BRIEF_CREW_ID } from '../worker/src/catalog/qa-brief-contract.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/qa-polished-brief-pack');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.05;
const QA_BRIEF =
  'Draft product brief for a fictional Cedar Steam cafe autumn launch. Audience: neighborhood regulars and nearby remote workers. Goals: increase weekend foot traffic without paid ads. Constraints: fictional brand only, no celebrity endorsements. Open questions: outdoor heater availability; volunteer host for kids craft corner.';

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
  if (!existsSync(COST_LEDGER)) return 1.424316;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
  };
  return typeof body.total_actual_provider_usd === 'number'
    ? body.total_actual_provider_usd
    : 1.424316;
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
          crew: OFFICIAL_QA_BRIEF_CREW_ID,
          note: entry.status,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number) {
  const q = computeQaBriefQuote({ text: QA_BRIEF });
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_QA_BRIEF_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd: +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(4),
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(4),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    note: 'TECH RECORD before any paid provider call; no retry; QI is separate review step',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[qa-brief] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

function autoQa(draft: string, checklist: string, docx: Uint8Array) {
  const checks = {
    QB_A1_docx_ooxml: docx[0] === 0x50 && docx[1] === 0x4b,
    QB_A2_docx_parts: new TextDecoder('latin1').decode(docx).includes('word/document.xml'),
    QB_A3_draft_sections:
      /##\s*Goal/i.test(draft) &&
      /##\s*Audience/i.test(draft) &&
      /##\s*Facts/i.test(draft) &&
      /##\s*Assumptions/i.test(draft),
    QB_A4_checklist_shape:
      checklist.includes('# QA Checklist') &&
      checklist.includes('## Verdict') &&
      checklist.includes('## Coverage') &&
      checklist.includes('## Fix suggestions'),
    QB_A5_distinct_artifacts: draft.trim() !== checklist.trim() && draft.length > 100 && checklist.length > 80,
    QB_A6_no_provider_leak: !/openrouter|runware|gemini|deepseek|seedream/i.test(draft + checklist),
    QB_A7_no_fake_metrics: !/\d+(\.\d+)?[kKmM]?\+?\s*(followers|likes|views|rating)/i.test(
      draft + checklist,
    ),
    QB_A8_no_live_search_claim: !/live web search|即時上網|实时上网/i.test(draft + checklist),
  };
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
  if (!runware && !openrouter) {
    console.error('LIVE BLOCKED: need RUNWARE_API_KEY or OPENROUTER_API_KEY');
    process.exit(2);
  }

  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    ...(runware ? { RUNWARE_API_KEY: runware } : {}),
    ...(openrouter ? { OPENROUTER_API_KEY: openrouter } : {}),
  });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  process.env.BTAI_SAMPLE_SPENT_USD = String(spent);
  process.env.BTAI_QA_BRIEF_HARD_CAP_USD = String(HARD_CAP_USD);

  const draftCat = await getDraftCatalog(db, { environment: 'test' });
  const crew = draftCat.payload.crews.find((c) => c.id === OFFICIAL_QA_BRIEF_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  await replaceDraftCatalog(db, draftCat.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral qa-brief live sample');

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_QA_BRIEF_CREW_ID,
    { text: QA_BRIEF },
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(
    `[qa-brief] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} hard_cap=${HARD_CAP_USD}`,
  );

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: QA_BRIEF });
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
          crew_id: OFFICIAL_QA_BRIEF_CREW_ID,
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
      id: `qa-brief-${new Date().toISOString()}`,
      crew: OFFICIAL_QA_BRIEF_CREW_ID,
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
    console.error('[qa-brief] FAIL', err);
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

  let draftMd = '';
  let checklistMd = '';
  let docx: Uint8Array | null = null;
  const hashes: Record<string, string> = {};

  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const buf = new Uint8Array(await obj.arrayBuffer());
    const name = row.object_key.split('/').pop() || 'artifact';
    writeFileSync(join(OUT, name), buf);
    hashes[name] = sha256(buf);
    if (name === 'draft-brief.md') draftMd = new TextDecoder().decode(buf);
    if (name === 'qa-checklist.md') checklistMd = new TextDecoder().decode(buf);
    if (name === 'brief.docx') docx = buf;
  }

  if (!draftMd || !checklistMd || !docx) throw new Error('QA_BRIEF_ARTIFACTS_MISSING');
  const qa = autoQa(draftMd, checklistMd, docx);

  copyFileSync(join(OUT, 'brief.docx'), join(WEB_SAMPLES, 'qa-brief-sample.docx'));
  copyFileSync(join(OUT, 'qa-checklist.md'), join(WEB_SAMPLES, 'qa-brief-checklist.md'));
  copyFileSync(join(OUT, 'draft-brief.md'), join(WEB_SAMPLES, 'qa-brief-draft.md'));
  // Text preview for Markets card (honest — not a fake metric poster).
  writeFileSync(
    join(WEB_SAMPLES, 'qa-brief-preview.txt'),
    [
      'QA-Polished Brief Pack — sample preview',
      '',
      draftMd.split('\n').slice(0, 12).join('\n'),
      '',
      '— QA Checklist excerpt —',
      checklistMd.split('\n').slice(0, 10).join('\n'),
    ].join('\n'),
  );

  const manifest = {
    crew_id: OFFICIAL_QA_BRIEF_CREW_ID,
    crew_version: 'v1.0',
    generated_at: new Date().toISOString(),
    input_rights_note: 'Fictional Cedar Steam cafe brief — no third-party IP.',
    prompt_summary: QA_BRIEF.slice(0, 160),
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live',
    artifacts: [
      'design/official-crews/qa-polished-brief-pack/brief.docx',
      'design/official-crews/qa-polished-brief-pack/draft-brief.md',
      'design/official-crews/qa-polished-brief-pack/qa-checklist.md',
    ],
    hashes,
    quality: {
      ...qa.checks,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/qa-brief-sample.docx',
      '/crew-samples/qa-brief-checklist.md',
      '/crew-samples/qa-brief-draft.md',
      '/crew-samples/qa-brief-preview.txt',
    ],
    ui_replaced: false,
    no_retry: true,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `qa-brief-${new Date().toISOString()}`,
    crew: OFFICIAL_QA_BRIEF_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Writer+QI+DOCX; no retry; publish only after independent review',
  });

  console.log('[qa-brief] cost_usd=', cost, 'qa=', qa);
  console.log('[qa-brief] sha256 docx=', hashes['brief.docx']);
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
