#!/usr/bin/env npx tsx
/**
 * Photo Restyle → Size Pack — Quote tech record → single live sample (no retry).
 *
 * Blocker fixed: Riverflow negativePrompt removed. This is a NEW vertical slice
 * after that fix — not a silent retry of the prior FAIL_PROVIDER_PARAM run.
 *
 * Source: rights-clear origami crane (no people / brands) from idea-to-video style frame.
 *
 * Usage:
 *   npx tsx scripts/photo-restyle-sample.mts --quote-only
 *   npx tsx scripts/photo-restyle-sample.mts --live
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
import { computePhotoRestyleQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { isPng, readPngDimensions } from '../worker/src/skills/handlers/png-fit.ts';
import { PHOTO_RESTYLE_SIZE_PACK } from '../worker/src/catalog/photo-restyle-contract.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import { validateImageSemantics, allGatesPass } from '../worker/src/catalog/semantic-quality-gates.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/photo-restyle-size-pack');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.15;
/**
 * Rights-clear fixture: fictional origami crane style-frame (no people / brands / third-party IP).
 * File extension is .png but bytes are JPEG — we normalize to source.jpg.
 */
const SOURCE_ORIGIN = join(
  root,
  'design/official-crews/idea-to-video-concept/style-frame.png',
);
const STYLE_BRIEF =
  'Restyle as a clean flat illustration with soft limited palette and gentle shapes. Keep the origami crane and wooden desk recognizable. No readable text, logos, watermarks, people, celebrity likeness, or photorealistic finish.';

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
  if (!existsSync(COST_LEDGER)) return 1.47165;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
    entries?: Array<{ actual_provider_usd?: number }>;
  };
  if (typeof body.total_actual_provider_usd === 'number') return body.total_actual_provider_usd;
  return (body.entries ?? []).reduce(
    (s, row) => s + (typeof row.actual_provider_usd === 'number' ? row.actual_provider_usd : 0),
    0,
  );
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
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number) {
  const q = computePhotoRestyleQuote({ text: STYLE_BRIEF });
  const record = {
    at: new Date().toISOString(),
    crew: 'official.photo-restyle-size-pack',
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd: +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(4),
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(4),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    source: 'design/official-crews/idea-to-video-concept/style-frame.png → source.jpg',
    source_rights:
      'Owned fictional origami crane still (idea-to-video style-frame); no people, no third-party IP',
    blocker_context:
      'NEW live after Riverflow negativePrompt removal — not silent retry of FAIL_PROVIDER_PARAM',
    size_pack: PHOTO_RESTYLE_SIZE_PACK.map((s) => s.write_id),
    note: 'TECH RECORD before any paid provider call; samples=1; no retry/model swap',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[photo-restyle] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

async function meanAbsDiff(
  aPath: string,
  bPath: string,
): Promise<{ mad: number; aHash: string; bHash: string }> {
  const aBuf = readFileSync(aPath);
  const bBuf = readFileSync(bPath);
  const size = 64;
  const [aRaw, bRaw] = await Promise.all([
    sharp(aBuf).resize(size, size, { fit: 'fill' }).ensureAlpha().raw().toBuffer(),
    sharp(bBuf).resize(size, size, { fit: 'fill' }).ensureAlpha().raw().toBuffer(),
  ]);
  let sum = 0;
  const n = Math.min(aRaw.length, bRaw.length);
  for (let i = 0; i < n; i++) sum += Math.abs(aRaw[i]! - bRaw[i]!);
  return {
    mad: sum / n,
    aHash: sha256(aBuf),
    bHash: sha256(bBuf),
  };
}

async function assertNotSimpleResize(sourcePath: string, restylePath: string) {
  const cmp = await meanAbsDiff(sourcePath, restylePath);
  if (cmp.aHash === cmp.bHash) {
    throw new Error('RESTYLE_IDENTICAL_TO_SOURCE');
  }
  // Plain resize of same photo stays very close in this 64² proxy; restyle should diverge.
  if (cmp.mad < 8) {
    throw new Error(`RESTYLE_TOO_SIMILAR_TO_SOURCE mad=${cmp.mad.toFixed(2)}`);
  }
  return cmp;
}

async function writeThumbnailLineage(restylePath: string, restyleSha: string) {
  const thumbPath = join(OUT, 'preview-thumb.jpg');
  const webThumb = join(WEB_SAMPLES, 'photo-restyle-preview.jpg');
  await sharp(restylePath)
    .resize(960, 540, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(thumbPath);
  copyFileSync(thumbPath, webThumb);
  copyFileSync(restylePath, join(WEB_SAMPLES, 'photo-restyle-restyle.png'));
  copyFileSync(restylePath, join(WEB_SAMPLES, 'photo-restyle-preview.png'));
  const previewSha = sha256(readFileSync(thumbPath));
  const lineage = {
    source_artifact_sha256: restyleSha,
    preview_sha256: previewSha,
    renderer: 'image_thumbnail' as const,
    renderer_version: 'sharp@cover-960x540',
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en:
      'Thumbnail derived from exact downloadable restyle.png (cover crop); Markets downloads use the same PNG bytes.',
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);
  return { lineage, thumbPath, webThumb };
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
  if (!runware) {
    console.error('LIVE BLOCKED: RUNWARE_API_KEY missing');
    process.exit(2);
  }
  if (!existsSync(SOURCE_ORIGIN)) {
    console.error('SOURCE_ORIGIN_MISSING');
    process.exit(2);
  }

  // Normalize origin bytes to JPEG source.jpg (origin is JPEG payload despite .png name).
  const sourceJpgPath = join(OUT, 'source.jpg');
  await sharp(SOURCE_ORIGIN).jpeg({ quality: 92, mozjpeg: true }).toFile(sourceJpgPath);
  const jpg = readFileSync(sourceJpgPath);

  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    RUNWARE_API_KEY: runware,
  });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  process.env.BTAI_SAMPLE_SPENT_USD = String(spent);
  process.env.BTAI_PHOTO_RESTYLE_HARD_CAP_USD = String(HARD_CAP_USD);

  // Ephemeral executable for isolated sample DB only.
  const draft = await getDraftCatalog(db, { environment: 'test' });
  const crew = draft.payload.crews.find((c) => c.id === 'official.photo-restyle-size-pack');
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral photo-restyle live sample (post-blocker)');

  const assetId = crypto.randomUUID();
  const objectKey = `users/test-user-1/assets/${assetId}`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
       VALUES (?, 'test-user-1', ?, 'image/jpeg', ?, 'ready', ?)`,
    )
    .bind(assetId, objectKey, jpg.byteLength, now)
    .run();
  await env.ASSETS.put(objectKey, jpg);

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    'official.photo-restyle-size-pack',
    { text: STYLE_BRIEF, asset_ids: [assetId] },
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(
    `[photo-restyle] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} est_usd=${record.est_platform_usd} hard_cap=${HARD_CAP_USD} prior=${spent}`,
  );

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
    text: STYLE_BRIEF,
    asset_ids: [assetId],
  });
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
    const reservation = await db
      .prepare(`SELECT status, reserved_credits FROM task_reservations WHERE task_id = ?`)
      .bind(finalTask.id)
      .first<{ status: string; reserved_credits: number }>();
    writeFileSync(
      join(OUT, 'manifest.json'),
      JSON.stringify(
        {
          crew_id: 'official.photo-restyle-size-pack',
          quote_id: quote.id,
          task_id: finalTask.id,
          mock_or_live: 'live_failed',
          quality_verdict: /moderat|invalidProviderContent/i.test(String(err))
            ? 'FAIL_CONTENT_MODERATION'
            : 'FAIL_PROVIDER',
          error: String(err).slice(0, 800),
          reservation_status: reservation?.status ?? null,
          ui_replaced: false,
          no_retry: true,
          source: 'origami-crane style-frame (no people)',
        },
        null,
        2,
      ) + '\n',
    );
    // Prefer 0 when rejected before inference; otherwise book conservative est under hard_cap.
    const booked = /unsupportedParameter|RUNWARE_API_KEY|PHOTO_RESTYLE_/i.test(String(err))
      ? 0
      : Math.min(0.04, HARD_CAP_USD);
    appendLedger({
      id: `photo-restyle-${new Date().toISOString()}`,
      crew: 'official.photo-restyle-size-pack',
      at: new Date().toISOString(),
      quote_credits: quote.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: booked,
      quote_id: quote.id,
      task_id: finalTask.id,
      status: 'FAIL',
      error: String(err).slice(0, 500),
      source: 'idea-to-video style-frame → source.jpg',
      note: 'post-blocker live; no retry; Release expected',
    });
    console.error('✗ photo-restyle failed (no retry):', String(err).slice(0, 200));
    db.close();
    process.exit(1);
  }

  const artifacts = await db
    .prepare(
      `SELECT a.artifact_type, v.object_key
       FROM artifacts a
       INNER JOIN artifact_versions v ON v.artifact_id = a.id
       WHERE a.task_id = ?
       ORDER BY a.created_at ASC`,
    )
    .bind(finalTask.id)
    .all<{ artifact_type: string; object_key: string }>();

  const hashes: Record<string, string> = {
    source_jpg: sha256(jpg),
  };
  const saved: string[] = [];
  let providerCost = 0.02;
  const succeeded = await db
    .prepare(
      `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
    )
    .bind(finalTask.id)
    .first<{ payload_json: string }>();
  if (succeeded?.payload_json) {
    try {
      const p = JSON.parse(succeeded.payload_json) as { provider_cost_usd?: number };
      if (typeof p.provider_cost_usd === 'number') providerCost = p.provider_cost_usd;
    } catch {
      /* keep */
    }
  }
  if (providerCost > HARD_CAP_USD) throw new Error(`HARD_CAP_EXCEEDED:${providerCost}`);
  if (spent + providerCost >= BATCH_USD_CEILING) {
    throw new Error(`BATCH_CEILING_BREACH:${spent + providerCost}`);
  }

  let restylePath = '';
  let restyleOk = false;
  const sizeDims: Record<string, { w: number; h: number; ok: boolean; sha: string }> = {};
  const sizeBytes: Record<string, Buffer> = {};

  for (const row of artifacts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj?.body) continue;
    const bytes =
      obj.body instanceof Uint8Array ? Buffer.from(obj.body) : Buffer.from(obj.body as ArrayBuffer);
    const name = row.object_key.split('/').pop() || 'artifact.png';
    const path = join(OUT, name);
    writeFileSync(path, bytes);
    hashes[name] = sha256(bytes);
    saved.push(path);
    copyFileSync(path, join(WEB_SAMPLES, `photo-restyle-${name}`));
    const pngOk = isPng(bytes);
    const dims = readPngDimensions(bytes);
    const imgGate = validateImageSemantics(bytes, { minBytes: 2_000 });
    if (name === 'restyle.png') {
      restyleOk = pngOk && allGatesPass(imgGate);
      restylePath = path;
    }
    const pack = PHOTO_RESTYLE_SIZE_PACK.find((s) => s.write_id === name);
    if (pack && dims) {
      sizeBytes[name] = bytes;
      sizeDims[name] = {
        w: dims.width,
        h: dims.height,
        ok:
          pngOk &&
          dims.width === pack.width &&
          dims.height === pack.height &&
          allGatesPass(imgGate),
        sha: hashes[name]!,
      };
    }
  }
  copyFileSync(sourceJpgPath, join(WEB_SAMPLES, 'photo-restyle-source.jpg'));

  if (!restylePath || !restyleOk) throw new Error('RESTYLE_ARTIFACT_MISSING_OR_INVALID');

  const styleDiff = await assertNotSimpleResize(sourceJpgPath, restylePath);

  // Size pack: exact dims; must not all be identical bytes; cover crops differ by aspect.
  const sizesOk = PHOTO_RESTYLE_SIZE_PACK.every((s) => sizeDims[s.write_id]?.ok);
  const sizeHashes = PHOTO_RESTYLE_SIZE_PACK.map((s) => sizeDims[s.write_id]?.sha);
  const uniqueSizes = new Set(sizeHashes.filter(Boolean));
  const sizesNotDuplicate = uniqueSizes.size === PHOTO_RESTYLE_SIZE_PACK.length;

  // Aspect-aware: 1080x1080 vs 1920x1080 should differ (cover crop), not stretched clone.
  let aspectCropOk = true;
  if (sizeBytes['size-1080x1080.png'] && sizeBytes['size-1920x1080.png']) {
    const sq = await sharp(sizeBytes['size-1080x1080.png']!)
      .resize(64, 36, { fit: 'fill' })
      .raw()
      .toBuffer();
    const wide = await sharp(sizeBytes['size-1920x1080.png']!)
      .resize(64, 36, { fit: 'fill' })
      .raw()
      .toBuffer();
    let sum = 0;
    for (let i = 0; i < sq.length; i++) sum += Math.abs(sq[i]! - wide[i]!);
    const mad = sum / sq.length;
    // Identical stretch would be ~0; cover crops of different AR should diverge.
    aspectCropOk = mad > 2;
  }

  const { lineage } = await writeThumbnailLineage(restylePath, hashes['restyle.png']!);

  const quality = {
    PR_A1_restyle_png: restyleOk,
    PR_A2_size_dims: sizesOk,
    PR_A3_size_details: sizeDims,
    PR_A4_artifact_count: saved.length >= 4,
    PR_A5_source_rights: 'owned origami crane style-frame (no people/brands)',
    PR_S1_not_identical_source: styleDiff.aHash !== styleDiff.bHash,
    PR_S2_style_changed_mad: styleDiff.mad,
    PR_S3_sizes_unique_hashes: sizesNotDuplicate,
    PR_S4_aspect_cover_not_stretch: aspectCropOk,
    PR_S5_preview_lineage: lineage,
    verdict:
      restyleOk &&
      sizesOk &&
      saved.length >= 4 &&
      styleDiff.mad >= 8 &&
      sizesNotDuplicate &&
      aspectCropOk
        ? 'PASS_AUTO'
        : 'FAIL',
  };

  writeFileSync(
    join(OUT, 'manifest.json'),
    JSON.stringify(
      {
        crew_id: 'official.photo-restyle-size-pack',
        crew_version: 'v1.1',
        generated_at: new Date().toISOString(),
        input_rights_note:
          'Owned fictional origami crane still from idea-to-video style-frame — no people, no third-party IP.',
        prompt_summary: STYLE_BRIEF.slice(0, 200),
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        est_platform_usd: record.est_platform_usd,
        hard_cap_usd: HARD_CAP_USD,
        samples: 1,
        actual_provider_cost_usd: providerCost,
        mock_or_live: 'live',
        hashes,
        preview_lineage: lineage,
        quality,
        web_samples: [
          '/crew-samples/photo-restyle-restyle.png',
          '/crew-samples/photo-restyle-preview.png',
          '/crew-samples/photo-restyle-preview.jpg',
          '/crew-samples/photo-restyle-restyle.png',
          '/crew-samples/photo-restyle-size-1080x1080.png',
          '/crew-samples/photo-restyle-size-1080x1350.png',
          '/crew-samples/photo-restyle-size-1920x1080.png',
          '/crew-samples/photo-restyle-source.jpg',
        ],
        ui_replaced: false,
        no_retry: true,
        blocker_context: 'post negativePrompt removal; new live slice',
      },
      null,
      2,
    ) + '\n',
  );

  appendLedger({
    id: `photo-restyle-${new Date().toISOString()}`,
    crew: 'official.photo-restyle-size-pack',
    at: new Date().toISOString(),
    quote_credits: quote.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: providerCost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: quality.verdict === 'PASS_AUTO' ? 'PASS_AUTO' : 'FAIL_AUTO_QA',
    source: 'idea-to-video style-frame → source.jpg',
    note: 'post-blocker live; pending independent blind before executable:true',
  });

  console.log(
    quality.verdict === 'PASS_AUTO'
      ? `✓ photo-restyle AUTO PASS cost≈$${providerCost.toFixed(4)} mad=${styleDiff.mad.toFixed(1)}`
      : `✗ photo-restyle auto quality fail cost≈$${providerCost.toFixed(4)}`,
  );
  console.log('hashes.restyle', hashes['restyle.png']?.slice(0, 16));
  console.log('preview_lineage', lineage.renderer, lineage.preview_sha256.slice(0, 16));
  db.close();
  process.exit(quality.verdict === 'PASS_AUTO' ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
