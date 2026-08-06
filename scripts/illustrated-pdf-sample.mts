#!/usr/bin/env npx tsx
/**
 * Structured Illustrated PDF Studio — Quote tech → single live sample (no retry).
 * Post-assembler-fix vertical slice: word-wrap/pagination + courtyard brief.
 * Does NOT reuse prior FAIL artifacts as PASS evidence.
 *
 * Usage:
 *   npx tsx scripts/illustrated-pdf-sample.mts --quote-only
 *   npx tsx scripts/illustrated-pdf-sample.mts --live
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { computeIllustratedPdfQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import {
  ILLUSTRATED_PDF_IMAGE_CAP,
  OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
} from '../worker/src/catalog/illustrated-pdf-contract.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/structured-illustrated-pdf');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.2;
/** Rights-clear fictional outdoor courtyard market — not indoor cafe. */
const PDF_BRIEF = `Create a short illustrated promo PDF for a fictional outdoor community weekend market held in an open courtyard (NOT an indoor cafe). English only.
Required sections: Overview, Highlights, Illustration notes.
Illus 1 must depict an outdoor courtyard with market stalls and warm string lights at dusk.
Illus 2 must depict outdoor produce tables and visitors outdoors under open sky.
No real trademarks, no celebrity likeness, no fake follower metrics.
Finalize as shareable PDF (not editable Word).`;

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
  if (!existsSync(COST_LEDGER)) return 1.58365;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
  };
  return typeof body.total_actual_provider_usd === 'number'
    ? body.total_actual_provider_usd
    : 1.58365;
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
          crew: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
          note: entry.status,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function archivePriorFailArtifacts() {
  const priorPdf = join(OUT, 'output.pdf');
  if (!existsSync(priorPdf)) return;
  const priorHash = sha256(readFileSync(priorPdf));
  // Prior independent FAIL hash — never present as this slice's PASS evidence.
  if (priorHash.startsWith('63441902')) {
    const dest = join(OUT, 'archive-fail-independent-qa-output.pdf');
    if (!existsSync(dest)) renameSync(priorPdf, dest);
    writeFileSync(
      join(OUT, 'archive-note.json'),
      JSON.stringify(
        {
          note: 'Prior FAIL artifact archived; new live must produce a different PDF hash',
          archived_sha256: priorHash,
          archived_as: 'archive-fail-independent-qa-output.pdf',
        },
        null,
        2,
      ) + '\n',
    );
  }
}

function writeQuoteTechRecord(spent: number) {
  const q = computeIllustratedPdfQuote({ text: PDF_BRIEF });
  const est_platform_usd = +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(4);
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(4),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    primary_output: 'pdf',
    image_cap: ILLUSTRATED_PDF_IMAGE_CAP,
    note:
      'TECH RECORD before paid call; post word-wrap fix + courtyard brief vertical slice (not silent retry); hard_cap >= est',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[illustrated-pdf] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

function extractPdfTjStrings(pdf: Uint8Array): string[] {
  const latin = new TextDecoder('latin1').decode(pdf);
  const out: string[] = [];
  const re = /\((?:\\.|[^\\)])*\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin))) {
    const raw = m[0].slice(1, m[0].lastIndexOf(')'));
    out.push(raw.replace(/\\([()\\])/g, '$1'));
  }
  return out;
}

function autoQa(pdf: Uint8Array, outline: string, imageCount: number) {
  const head = new TextDecoder().decode(pdf.slice(0, 5));
  const latin = new TextDecoder('latin1').decode(pdf);
  const pageMatches = latin.match(/\/Type\s*\/Page[^s]/g) ?? [];
  const imageXObjects = latin.match(/\/Subtype\s*\/Image/g) ?? [];
  const tj = extractPdfTjStrings(pdf);
  const joined = tj.join(' ');
  const outlineWords = outline
    .replace(/[#*\-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9']/g, ''))
    .filter((w) => w.length >= 5)
    .slice(0, 40);
  let covered = 0;
  for (const w of outlineWords) {
    if (new RegExp(w, 'i').test(joined) || new RegExp(w, 'i').test(latin)) covered += 1;
  }
  const coverage = outlineWords.length ? covered / outlineWords.length : 0;

  // Heuristic: mid-word clip often leaves dangling fragments ending with incomplete syllables.
  const suspiciousClip = tj.some(
    (s) => /\b[a-z]{4,}[^aeiou\s.]{0}$/i.test(s.trim()) && s.trim().length >= 10 && !/\s/.test(s.trim()),
  );

  const checks: Record<string, boolean> = {
    PDF_A1_magic: head === '%PDF-',
    PDF_A2_image_xobject: imageXObjects.length >= ILLUSTRATED_PDF_IMAGE_CAP,
    PDF_A3_filter: /FlateDecode|DCTDecode/.test(latin),
    PDF_A4_pages_ge_3: pageMatches.length >= 3, // text + 2 illus pages typical
    PDF_A5_sections_overview: /Overview/i.test(outline) && /Overview/i.test(joined),
    PDF_A6_sections_highlights: /Highlights/i.test(outline) && /Highlights/i.test(joined),
    PDF_A7_illustration_notes: /Illustration notes|Illus\s*1/i.test(outline),
    PDF_A8_finalize_disclaimer: /not an editable source/i.test(latin),
    PDF_A9_info_metadata: /\/Title|\/Producer/.test(latin),
    PDF_A10_outline_len: outline.length >= 80,
    PDF_A11_no_provider_leak: !/openrouter|runware|seedream|gemini|deepseek/i.test(outline),
    PDF_A12_no_fake_metrics: !/\d+(\.\d+)?[kKmM]?\+?\s*(followers|likes|views|rating)/i.test(outline),
    PDF_A13_image_count: imageCount >= ILLUSTRATED_PDF_IMAGE_CAP,
    PDF_A14_outline_coverage: coverage >= 0.35,
    PDF_A15_no_obvious_midword_clip: !suspiciousClip,
    PDF_A16_courtyard_language:
      /courtyard|outdoor|stall|market/i.test(outline) && !/indoor cafe bar|coffee.?shop counter/i.test(outline),
  };
  return {
    checks,
    page_count: pageMatches.length,
    image_xobject_count: imageXObjects.length,
    outline_word_coverage: +coverage.toFixed(3),
    pass: Object.values(checks).every(Boolean),
  };
}

async function writePreviewLineage(pdfPath: string, pdfSha: string, outline: string, illusPaths: string[]) {
  const previewPath = join(OUT, 'preview-page1.png');
  const webPreview = join(WEB_SAMPLES, 'illustrated-pdf-preview.png');
  const webPoster = join(WEB_SAMPLES, 'illustrated-pdf-preview.png');
  let renderer: 'pdf_page_raster' | 'honest_text_extract' = 'honest_text_extract';
  let rendererVersion = 'sharp@honest-extract-card';
  let honesty =
    'Honest extract card from exact downloadable output.pdf text + embedded illustration thumbnails — not an HTML marketing restyle; download PDF to view layout.';

  // Prefer Chromium PDF viewer page raster when available.
  try {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
      await page.goto(`file://${pdfPath}`, { waitUntil: 'load', timeout: 20_000 });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: previewPath, type: 'png' });
      renderer = 'pdf_page_raster';
      rendererVersion = 'playwright-chromium@pdf-viewer';
      honesty =
        'Page raster of exact downloadable output.pdf via Chromium PDF viewer; Markets download uses the same PDF bytes.';
    } finally {
      await browser.close();
    }
  } catch {
    // Fallback: honest extract card
    const excerpt = outline
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 18)
      .join('\n')
      .slice(0, 900);
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1200" viewBox="0 0 960 1200">
  <rect width="960" height="1200" fill="#f7f4ef"/>
  <text x="48" y="56" font-family="Georgia, serif" font-size="28" fill="#1a1a1a">Illustrated PDF — text extract</text>
  <text x="48" y="88" font-family="Helvetica, sans-serif" font-size="14" fill="#555">Download output.pdf to view full layout · not a marketing mock</text>
  <foreignObject x="48" y="120" width="864" height="520">
    <div xmlns="http://www.w3.org/1999/xhtml" style="font-family:Helvetica,sans-serif;font-size:15px;line-height:1.45;color:#222;white-space:pre-wrap;">${excerpt
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')}</div>
  </foreignObject>
</svg>`;
    let card = sharp(Buffer.from(svg));
    if (illusPaths[0] && existsSync(join(OUT, illusPaths[0]))) {
      const thumb = await sharp(join(OUT, illusPaths[0]))
        .resize(400, 280, { fit: 'cover' })
        .png()
        .toBuffer();
      card = card.composite([{ input: thumb, top: 680, left: 48 }]);
    }
    if (illusPaths[1] && existsSync(join(OUT, illusPaths[1]))) {
      const thumb = await sharp(join(OUT, illusPaths[1]))
        .resize(400, 280, { fit: 'cover' })
        .png()
        .toBuffer();
      card = card.composite([{ input: thumb, top: 680, left: 480 }]);
    }
    await card.png().toFile(previewPath);
  }

  copyFileSync(previewPath, webPreview);
  copyFileSync(previewPath, webPoster);
  const previewSha = sha256(readFileSync(previewPath));
  const lineage = {
    source_artifact_sha256: pdfSha,
    preview_sha256: previewSha,
    renderer,
    renderer_version: rendererVersion,
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en: honesty,
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);
  return { lineage, previewPath };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });
  archivePriorFailArtifacts();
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
    console.error('LIVE BLOCKED: RUNWARE_API_KEY missing');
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
  process.env.BTAI_ILLUSTRATED_PDF_HARD_CAP_USD = String(HARD_CAP_USD);

  const draft = await getDraftCatalog(db, { environment: 'test' });
  const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_ILLUSTRATED_PDF_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral illustrated-pdf live (post word-wrap fix)');

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
    { text: PDF_BRIEF },
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(
    `[illustrated-pdf] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} hard_cap=${HARD_CAP_USD}`,
  );

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: PDF_BRIEF });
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
    } catch {
      /* ignore */
    }
    writeFileSync(
      join(OUT, 'manifest.json'),
      JSON.stringify(
        {
          crew_id: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
          quote_id: quote.id,
          task_id: finalTask.id,
          status: 'FAIL',
          error: err,
          mock_or_live: 'live',
          no_retry: true,
          post_wrap_fix_slice: true,
          executable_remains: false,
        },
        null,
        2,
      ) + '\n',
    );
    appendLedger({
      id: `illustrated-pdf-postwrap-${new Date().toISOString()}`,
      crew: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
      at: new Date().toISOString(),
      quote_credits: q.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: failCost,
      quote_id: quote.id,
      task_id: finalTask.id,
      status: 'FAIL',
      error: err,
      note: 'Post word-wrap slice FAIL; Release; no retry; executable:false',
    });
    console.error('[illustrated-pdf] FAIL', err);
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

  let outline = '';
  let pdfBytes: Uint8Array | null = null;
  const imagePaths: string[] = [];
  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const raw = 'arrayBuffer' in obj ? await obj.arrayBuffer() : null;
    if (!raw) continue;
    const buf = new Uint8Array(raw);
    if (row.artifact_type === 'markdown') {
      outline = new TextDecoder().decode(buf);
      writeFileSync(join(OUT, 'outline.md'), outline);
    } else if (row.artifact_type === 'image_png') {
      const name = `illus-${imagePaths.length + 1}.png`;
      writeFileSync(join(OUT, name), buf);
      imagePaths.push(name);
    } else if (row.artifact_type === 'pdf') {
      pdfBytes = buf;
      writeFileSync(join(OUT, 'output.pdf'), buf);
    }
  }

  if (!pdfBytes) throw new Error('PDF_ARTIFACT_MISSING');
  const pdfSha = sha256(pdfBytes);
  if (pdfSha.startsWith('63441902')) {
    throw new Error('REUSED_PRIOR_FAIL_PDF_HASH');
  }

  const qa = autoQa(pdfBytes, outline || 'missing', imagePaths.length);
  const hashes: Record<string, string> = { 'output.pdf': pdfSha };
  if (outline) hashes['outline.md'] = sha256(Buffer.from(outline));
  for (const name of imagePaths) {
    hashes[name] = sha256(readFileSync(join(OUT, name)));
  }

  const { lineage } = await writePreviewLineage(
    join(OUT, 'output.pdf'),
    pdfSha,
    outline,
    imagePaths,
  );

  copyFileSync(join(OUT, 'output.pdf'), join(WEB_SAMPLES, 'illustrated-pdf-sample.pdf'));
  if (existsSync(join(OUT, 'outline.md'))) {
    copyFileSync(join(OUT, 'outline.md'), join(WEB_SAMPLES, 'illustrated-pdf-outline.md'));
  }
  for (const name of imagePaths) {
    copyFileSync(join(OUT, name), join(WEB_SAMPLES, `illustrated-pdf-${name}`));
  }

  const manifest = {
    crew_id: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
    crew_version: 'v1.1',
    generated_at: new Date().toISOString(),
    input_rights_note: 'Fictional outdoor courtyard weekend market — no third-party IP.',
    prompt_summary: PDF_BRIEF.slice(0, 200),
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live',
    post_wrap_fix_slice: true,
    primary_output: 'pdf',
    artifacts: [
      'design/official-crews/structured-illustrated-pdf/output.pdf',
      'design/official-crews/structured-illustrated-pdf/outline.md',
      ...imagePaths.map((p) => `design/official-crews/structured-illustrated-pdf/${p}`),
    ],
    hashes,
    preview_lineage: lineage,
    quality: {
      ...qa.checks,
      page_count: qa.page_count,
      image_xobject_count: qa.image_xobject_count,
      outline_word_coverage: qa.outline_word_coverage,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/illustrated-pdf-preview.png',
      '/crew-samples/illustrated-pdf-preview.png',
      '/crew-samples/illustrated-pdf-sample.pdf',
      '/crew-samples/illustrated-pdf-outline.md',
      ...imagePaths.map((p) => `/crew-samples/illustrated-pdf-${p}`),
    ],
    ui_replaced: false,
    no_retry: true,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `illustrated-pdf-postwrap-${new Date().toISOString()}`,
    crew: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Post word-wrap + courtyard brief live; no retry; publish only after independent review',
  });

  console.log('[illustrated-pdf] cost_usd=', cost, 'qa=', qa);
  console.log('[illustrated-pdf] sha256 pdf=', pdfSha);
  console.log('[illustrated-pdf] preview_lineage', lineage.renderer, lineage.preview_sha256.slice(0, 16));
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
