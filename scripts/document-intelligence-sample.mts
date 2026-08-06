#!/usr/bin/env npx tsx
/**
 * Document Intelligence — Quote tech → single local-extract sample (no paid LLM/OCR).
 *
 * Usage:
 *   npx tsx scripts/document-intelligence-sample.mts --quote-only
 *   npx tsx scripts/document-intelligence-sample.mts --live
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
import { computeDocumentIntelligenceQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import { OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID } from '../worker/src/catalog/document-intelligence-contract.ts';
import { DOCX_MIME } from '../worker/src/providers/document-extract.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/document-intelligence');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const FIXTURE = join(OUT, 'fixture-intake.docx');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.01;

const args = new Set(process.argv.slice(2));
const quoteOnly = args.has('--quote-only');
const live = args.has('--live');

function sha256(bytes: Uint8Array | Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function loadPriorSpent(): number {
  if (!existsSync(COST_LEDGER)) return 1.654127;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
  };
  return typeof body.total_actual_provider_usd === 'number'
    ? body.total_actual_provider_usd
    : 1.654127;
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
          crew: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
          note: entry.status,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number) {
  const q = computeDocumentIntelligenceQuote({});
  const est_platform_usd = +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(6);
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(6),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    fixture: 'design/official-crews/document-intelligence/fixture-intake.docx',
    local_extract_only: true,
    not_ocr: true,
    note: 'TECH RECORD; born-digital local extract; no paid LLM/OCR; hard_cap >= est',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[doc-intel] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

function autoQa(ledger: string, report: string, fixtureSha: string) {
  const blob = `${ledger}\n${report}`;
  const checks: Record<string, boolean> = {
    DI_A1_honesty_report: /born-digital|not OCR|非.*OCR/i.test(report),
    DI_A2_honesty_ledger: /not OCR|born-digital|local extraction/i.test(ledger),
    DI_A3_sections_report:
      /##\s*Summary/i.test(report) &&
      /##\s*Document structure/i.test(report) &&
      /##\s*Limitations/i.test(report),
    DI_A4_ledger_sections:
      /##\s*Facts from provided materials/i.test(ledger) &&
      /##\s*Unknowns/i.test(ledger) &&
      /##\s*Needs human verification/i.test(ledger),
    DI_A5_source_sha: new RegExp(fixtureSha.slice(0, 12), 'i').test(blob),
    DI_A6_no_fake_http_citations: !/https?:\/\/(?!harbor-loom\.example)/i.test(blob),
    DI_A7_no_provider_leak: !/openrouter|runware|gemini|deepseek|api[_-]?key/i.test(blob),
    DI_A8_harbor_loom: /Harbor Loom/i.test(blob),
    DI_A9_table_or_sku: /HL-01|SKU|Linen/i.test(blob),
    DI_A10_sensitive_flag: /email_pattern|phone_like|sensitive/i.test(blob),
    DI_A11_no_invent_ocr: !/\bOCR completed\b|\bscanned pages transcribed\b/i.test(blob),
    DI_A12_pointer: /source-assumption-ledger/i.test(report),
    DI_A13_distinct_artifacts: ledger.trim() !== report.trim(),
    DI_A14_inference_none: /deterministic local extraction only/i.test(ledger),
  };
  return { checks, pass: Object.values(checks).every(Boolean) };
}

async function writePreview(report: string, reportSha: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines = report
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
  <rect width="960" height="1280" fill="#eef2f6"/>
  <text x="48" y="48" font-family="Georgia, serif" font-size="26" fill="#1a1a1a">Document Intelligence</text>
  <text x="48" y="78" font-family="Helvetica, sans-serif" font-size="14" fill="#666">Exact report.md extract — born-digital, NOT OCR</text>
  <text x="48" y="98" font-family="Helvetica, sans-serif" font-size="12" fill="#888">source sha256 ${reportSha.slice(0, 16)}…</text>
  ${textNodes}
</svg>`;
  const previewPath = join(OUT, 'preview-extract.png');
  await sharp(Buffer.from(svg)).png().toFile(previewPath);
  copyFileSync(previewPath, join(WEB_SAMPLES, 'document-intelligence-preview.png'));
  copyFileSync(previewPath, join(WEB_SAMPLES, 'document-intelligence-preview.png'));
  const previewSha = sha256(readFileSync(previewPath));
  const lineage = {
    source_artifact_sha256: reportSha,
    preview_sha256: previewSha,
    renderer: 'honest_text_extract' as const,
    renderer_version: 'sharp@honest-extract-svg-text',
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en:
      'Honest text extract from exact downloadable intelligence-report.md — born-digital extract, not OCR.',
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);
  return { lineage, previewPath };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });
  if (!existsSync(FIXTURE)) throw new Error('FIXTURE_MISSING');
  const fixtureBytes = readFileSync(FIXTURE);
  const fixtureSha = sha256(fixtureBytes);
  const spent = loadPriorSpent();
  const { q, record } = writeQuoteTechRecord(spent);

  if (!record.within_batch_if_hard_cap) {
    console.error('STOP: hard cap would breach batch ceiling');
    process.exit(2);
  }
  if (quoteOnly || !live) {
    console.log('Quote-only complete. Re-run with --live to execute.');
    process.exit(0);
  }

  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, { ENVIRONMENT: 'test', MOCK_AI_PROVIDERS: '1' });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  process.env.BTAI_SAMPLE_SPENT_USD = String(spent);

  const draftCat = await getDraftCatalog(db, { environment: 'test' });
  const crew = draftCat.payload.crews.find((c) => c.id === OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  crew.steps = [{ step_order: 1, worker_id: 'text_normalizer.utility.local' }];
  await replaceDraftCatalog(db, draftCat.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral document-intelligence live');

  const assetId = `asset_docintel_${crypto.randomUUID().slice(0, 8)}`;
  const objectKey = `users/test-user-1/assets/${assetId}.docx`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
       VALUES (?, 'test-user-1', ?, ?, ?, 'ready', ?)`,
    )
    .bind(assetId, objectKey, DOCX_MIME, fixtureBytes.byteLength, now)
    .run();
  await env.ASSETS.put(objectKey, fixtureBytes);

  const input = { asset_ids: [assetId], text: 'Extract Harbor Loom intake (rights-clear fixture).' };
  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
    input,
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(`[doc-intel] Quote ${quote.id} max_reserved=${quote.max_reserved_credits}`);

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, input);
  await getInlineTaskQueue().drain();
  const finalTask = (await getTask(db, 'test-user-1', task.id)) ?? task;

  if (finalTask.status !== 'succeeded') {
    const fail = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.failed' LIMIT 1`,
      )
      .bind(finalTask.id)
      .first<{ payload_json: string }>();
    writeFileSync(
      join(OUT, 'manifest.json'),
      JSON.stringify(
        {
          crew_id: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
          quote_id: quote.id,
          task_id: finalTask.id,
          status: 'FAIL',
          error: fail?.payload_json || finalTask.status,
          mock_or_live: 'live_local',
          no_retry: true,
          executable_remains: false,
        },
        null,
        2,
      ) + '\n',
    );
    appendLedger({
      id: `document-intelligence-${new Date().toISOString()}`,
      crew: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
      at: new Date().toISOString(),
      quote_credits: q.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: 0,
      quote_id: quote.id,
      task_id: finalTask.id,
      status: 'FAIL',
      note: 'Local extract FAIL; Release; no retry',
    });
    console.error('[doc-intel] FAIL', fail?.payload_json || finalTask.status);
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
  let reportMd = '';
  const hashes: Record<string, string> = { 'fixture-intake.docx': fixtureSha };

  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const buf = new Uint8Array(await obj.arrayBuffer());
    const name = row.object_key.split('/').pop() || 'artifact';
    writeFileSync(join(OUT, name), buf);
    hashes[name] = sha256(buf);
    if (name === 'source-assumption-ledger.md') ledgerMd = new TextDecoder().decode(buf);
    if (name === 'intelligence-report.md') reportMd = new TextDecoder().decode(buf);
  }

  if (!ledgerMd || !reportMd) throw new Error('DOCUMENT_INTELLIGENCE_ARTIFACTS_MISSING');
  const qa = autoQa(ledgerMd, reportMd, fixtureSha);
  const { lineage } = await writePreview(reportMd, hashes['intelligence-report.md']!);

  copyFileSync(join(OUT, 'intelligence-report.md'), join(WEB_SAMPLES, 'document-intelligence-sample.md'));
  copyFileSync(join(OUT, 'source-assumption-ledger.md'), join(WEB_SAMPLES, 'document-intelligence-ledger.md'));
  copyFileSync(FIXTURE, join(WEB_SAMPLES, 'document-intelligence-fixture.docx'));

  const manifest = {
    crew_id: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
    product_name: 'Document Intelligence',
    crew_version: 'v1.0',
    generated_at: new Date().toISOString(),
    input_rights_note: 'Repo fixture-intake.docx — fictional Harbor Loom; rights-clear.',
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live_local',
    local_extract_only: true,
    not_ocr: true,
    artifacts: [
      'design/official-crews/document-intelligence/intelligence-report.md',
      'design/official-crews/document-intelligence/source-assumption-ledger.md',
      'design/official-crews/document-intelligence/fixture-intake.docx',
    ],
    hashes,
    preview_lineage: lineage,
    quality: {
      ...qa.checks,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/document-intelligence-preview.png',
      '/crew-samples/document-intelligence-preview.png',
      '/crew-samples/document-intelligence-sample.md',
      '/crew-samples/document-intelligence-ledger.md',
      '/crew-samples/document-intelligence-fixture.docx',
    ],
    no_retry: true,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `document-intelligence-${new Date().toISOString()}`,
    crew: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Born-digital local extract; USD 0 provider; no OCR/LLM; no retry',
  });

  console.log('[doc-intel] cost_usd=', cost, 'qa=', qa);
  console.log('[doc-intel] sha256 report=', hashes['intelligence-report.md']);
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
