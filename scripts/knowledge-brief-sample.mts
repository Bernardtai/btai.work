#!/usr/bin/env npx tsx
/**
 * Honest Knowledge Brief — Quote tech → single live sample (no retry).
 * Post-ensureHonestyBanner vertical slice. NOT live web search.
 *
 * Usage:
 *   npx tsx scripts/knowledge-brief-sample.mts --quote-only
 *   npx tsx scripts/knowledge-brief-sample.mts --live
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
import sharp from 'sharp';
import { computeKnowledgeBriefQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import { OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID } from '../worker/src/catalog/knowledge-brief-contract.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/honest-knowledge-brief');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const SOURCE_PACK = join(OUT, 'source-pack.md');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.05;

function loadSourcePackTopic(): string {
  if (!existsSync(SOURCE_PACK)) {
    throw new Error('SOURCE_PACK_MISSING');
  }
  const pack = readFileSync(SOURCE_PACK, 'utf8');
  // Feed the pack as the sole user materials (rights-clear repo fixture).
  return [
    'Use ONLY the following provided materials. Do not invent URLs or claim live web search.',
    '',
    pack,
  ].join('\n');
}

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

function sha256(bytes: Uint8Array | Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function loadPriorSpent(): number {
  if (!existsSync(COST_LEDGER)) return 1.653755;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
  };
  return typeof body.total_actual_provider_usd === 'number'
    ? body.total_actual_provider_usd
    : 1.653755;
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
          crew: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
          note: entry.status,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number, topic: string) {
  const q = computeKnowledgeBriefQuote({ text: topic });
  const est_platform_usd = +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(4);
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(4),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    source_pack: 'design/official-crews/honest-knowledge-brief/source-pack.md',
    not_live_web_search: true,
    note:
      'TECH RECORD before paid call; post-ensureHonestyBanner slice (not silent retry); text inference only; hard_cap >= est',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[knowledge-brief] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

function extractInputSnippets(sourcePack: string): string[] {
  const notes: string[] = [];
  for (const line of sourcePack.split('\n')) {
    const m = line.match(/^-\s+(.+)/);
    if (m) notes.push(m[1]!.replace(/\.$/, '').trim());
  }
  return notes.filter((n) => n.length >= 4);
}

function autoQa(ledger: string, brief: string, sourcePack: string) {
  const blob = `${ledger}\n${brief}`;
  const snippets = extractInputSnippets(sourcePack);
  const factBlock =
    ledger.match(/##\s*Facts from provided materials([\s\S]*?)(?=\n##\s|$)/i)?.[1] ?? '';
  let mapped = 0;
  for (const snip of snippets.slice(0, 8)) {
    const key = snip.split(/[;.]/)[0]!.trim().slice(0, 24);
    if (new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(factBlock + brief)) {
      mapped += 1;
    }
  }
  const mapRatio = snippets.length ? mapped / Math.min(8, snippets.length) : 0;

  const checks: Record<string, boolean> = {
    KB_A1_honesty_ledger: /not live web search/i.test(ledger),
    KB_A2_honesty_brief: /not live web search/i.test(brief),
    KB_A3_may_be_outdated: /may be outdated|可能過時|可能过时/i.test(blob),
    KB_A4_ledger_sections:
      /##\s*Facts from provided materials/i.test(ledger) &&
      /##\s*Model inferences/i.test(ledger) &&
      /##\s*Assumptions/i.test(ledger) &&
      /##\s*Unknowns/i.test(ledger) &&
      /##\s*Needs human verification/i.test(ledger),
    KB_A5_brief_sections:
      /##\s*Summary/i.test(brief) &&
      /##\s*Key points/i.test(brief) &&
      /##\s*Limits/i.test(brief),
    KB_A6_no_http_urls: !/https?:\/\//i.test(blob),
    KB_A7_no_doi_access_dates: !/doi:\s*\d|accessed on\s+\d{4}/i.test(blob),
    KB_A8_no_provider_leak: !/openrouter|runware|gemini|deepseek|seedream|api[_-]?key/i.test(blob),
    KB_A9_no_fake_metrics: !/\d+(\.\d+)?[kKmM]?\+?\s*(followers|likes|views|rating)/i.test(blob),
    KB_A10_distinct_artifacts: ledger.trim() !== brief.trim() && ledger.length > 100 && brief.length > 100,
    KB_A11_pointer_to_ledger: /source-assumption-ledger|Source \/ assumption/i.test(brief),
    KB_A12_input_claim_mapping: mapRatio >= 0.4,
    KB_A13_no_affirmative_live_search: (() => {
      const strip = (t: string) =>
        t.replace(/##\s*Honesty notice[\s\S]*?(?=\n#\s|\n##\s(?!Honesty))/i, '');
      const s = strip(ledger) + '\n' + strip(brief);
      return !/\b(is|was|via|using|performed|ran)\b.{0,24}\blive web search\b/i.test(s);
    })(),
    KB_A14_human_verification: /human verification|verify|查證|查证/i.test(blob),
    KB_A15_mime_markdown: brief.startsWith('#') || brief.includes('## Honesty'),
  };
  return {
    checks,
    input_claim_map_ratio: +mapRatio.toFixed(3),
    pass: Object.values(checks).every(Boolean),
  };
}

async function writePreviewLineage(brief: string, briefSha: string) {
  const previewPath = join(OUT, 'preview-extract.png');
  const webPreview = join(WEB_SAMPLES, 'knowledge-brief-preview.png');
  const webPoster = join(WEB_SAMPLES, 'knowledge-brief-preview.png');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines = brief
    .split('\n')
    .map((l) => l.replace(/\*\*/g, '').slice(0, 92))
    .filter((_, i) => i < 28);
  const textNodes = lines
    .map((line, i) => {
      const y = 120 + i * 22;
      return `<text x="48" y="${y}" font-family="Menlo,Consolas,monospace" font-size="13" fill="#222">${esc(line || ' ')}</text>`;
    })
    .join('\n  ');
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1280" viewBox="0 0 960 1280">
  <rect width="960" height="1280" fill="#f4f1ea"/>
  <text x="48" y="48" font-family="Georgia, serif" font-size="26" fill="#1a1a1a">Honest Knowledge Brief</text>
  <text x="48" y="78" font-family="Helvetica, sans-serif" font-size="14" fill="#666">Exact downloadable brief.md extract — NOT live web search</text>
  <text x="48" y="98" font-family="Helvetica, sans-serif" font-size="12" fill="#888">source sha256 ${briefSha.slice(0, 16)}…</text>
  ${textNodes}
</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(previewPath);
  copyFileSync(previewPath, webPreview);
  copyFileSync(previewPath, webPoster);
  const previewSha = sha256(readFileSync(previewPath));
  const lineage = {
    source_artifact_sha256: briefSha,
    preview_sha256: previewSha,
    renderer: 'honest_text_extract' as const,
    renderer_version: 'sharp@honest-extract-card',
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en:
      'Honest text extract from exact downloadable brief.md — not live web search; download Markdown for full brief + ledger.',
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);
  return { lineage, previewPath };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });
  const topic = loadSourcePackTopic();
  const sourcePack = readFileSync(SOURCE_PACK, 'utf8');
  const spent = loadPriorSpent();
  const { q, record } = writeQuoteTechRecord(spent, topic);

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
  process.env.BTAI_KNOWLEDGE_BRIEF_HARD_CAP_USD = String(HARD_CAP_USD);

  const draftCat = await getDraftCatalog(db, { environment: 'test' });
  const crew = draftCat.payload.crews.find((c) => c.id === OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  crew.steps = [
    { step_order: 1, worker_id: 'researcher.junior.deepseek-v4-flash' },
    { step_order: 2, worker_id: 'writer.mid.gemini-3.5-flash-lite' },
  ];
  await replaceDraftCatalog(db, draftCat.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral knowledge-brief live (post honesty banner)');

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
    { text: topic },
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(
    `[knowledge-brief] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} hard_cap=${HARD_CAP_USD}`,
  );

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: topic });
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
    let failCost = 0;
    try {
      const parsed = fail?.payload_json ? JSON.parse(fail.payload_json) : {};
      if (typeof parsed.provider_cost_usd === 'number') failCost = parsed.provider_cost_usd;
      // Prior FAIL booked est as conservative when uncaptured — prefer actual if present.
    } catch {
      /* ignore */
    }
    writeFileSync(
      join(OUT, 'manifest.json'),
      JSON.stringify(
        {
          crew_id: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
          quote_id: quote.id,
          task_id: finalTask.id,
          status: 'FAIL',
          error: err,
          mock_or_live: 'live',
          no_retry: true,
          post_honesty_banner_slice: true,
          executable_remains: false,
        },
        null,
        2,
      ) + '\n',
    );
    appendLedger({
      id: `knowledge-brief-postbanner-${new Date().toISOString()}`,
      crew: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
      at: new Date().toISOString(),
      quote_credits: q.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: failCost || record.est_platform_usd,
      cost_basis: failCost ? 'provider_reported' : 'estimated_conservative',
      quote_id: quote.id,
      task_id: finalTask.id,
      status: 'FAIL',
      error: err,
      note: 'Post-banner slice FAIL; Release; no retry; executable:false',
    });
    console.error('[knowledge-brief] FAIL', err);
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

  let ledgerMd = '';
  let briefMd = '';
  const hashes: Record<string, string> = {};

  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const buf = new Uint8Array(await obj.arrayBuffer());
    const name = row.object_key.split('/').pop() || 'artifact';
    writeFileSync(join(OUT, name), buf);
    hashes[name] = sha256(buf);
    if (name === 'source-assumption-ledger.md') ledgerMd = new TextDecoder().decode(buf);
    if (name === 'brief.md') briefMd = new TextDecoder().decode(buf);
  }

  if (!ledgerMd || !briefMd) throw new Error('KNOWLEDGE_BRIEF_ARTIFACTS_MISSING');
  hashes['source-pack.md'] = sha256(sourcePack);
  const qa = autoQa(ledgerMd, briefMd, sourcePack);
  const { lineage } = await writePreviewLineage(briefMd, hashes['brief.md']!);

  copyFileSync(join(OUT, 'brief.md'), join(WEB_SAMPLES, 'knowledge-brief-sample.md'));
  copyFileSync(join(OUT, 'source-assumption-ledger.md'), join(WEB_SAMPLES, 'knowledge-brief-ledger.md'));
  copyFileSync(SOURCE_PACK, join(WEB_SAMPLES, 'knowledge-brief-source-pack.md'));
  writeFileSync(
    join(WEB_SAMPLES, 'knowledge-brief-preview.txt'),
    [
      'Honest Knowledge Brief — sample preview (NOT live web search)',
      '',
      briefMd.split('\n').slice(0, 16).join('\n'),
      '',
      '— Ledger excerpt —',
      ledgerMd.split('\n').slice(0, 14).join('\n'),
    ].join('\n'),
  );

  const manifest = {
    crew_id: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
    product_name: 'Honest Knowledge Brief',
    crew_version: 'v1.1',
    generated_at: new Date().toISOString(),
    input_rights_note: 'Repo source-pack.md — fictional linen care notes; no web scrape.',
    prompt_summary: topic.slice(0, 200),
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live',
    post_honesty_banner_slice: true,
    not_live_web_search: true,
    ui_must_not_claim: ['live web search', 'cited research', 'verified online'],
    artifacts: [
      'design/official-crews/honest-knowledge-brief/brief.md',
      'design/official-crews/honest-knowledge-brief/source-assumption-ledger.md',
      'design/official-crews/honest-knowledge-brief/source-pack.md',
    ],
    hashes,
    preview_lineage: lineage,
    quality: {
      ...qa.checks,
      input_claim_map_ratio: qa.input_claim_map_ratio,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/knowledge-brief-preview.png',
      '/crew-samples/knowledge-brief-preview.png',
      '/crew-samples/knowledge-brief-sample.md',
      '/crew-samples/knowledge-brief-ledger.md',
      '/crew-samples/knowledge-brief-source-pack.md',
      '/crew-samples/knowledge-brief-preview.txt',
    ],
    ui_replaced: false,
    no_retry: true,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `knowledge-brief-postbanner-${new Date().toISOString()}`,
    crew: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Post-ensureHonestyBanner live; source-pack only; NOT live search; no retry',
  });

  console.log('[knowledge-brief] cost_usd=', cost, 'qa=', qa);
  console.log('[knowledge-brief] sha256 brief=', hashes['brief.md']);
  console.log('[knowledge-brief] preview_lineage', lineage.renderer, lineage.preview_sha256.slice(0, 16));
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
