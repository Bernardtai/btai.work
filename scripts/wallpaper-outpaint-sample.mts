#!/usr/bin/env npx tsx
/**
 * Mobile Wallpaper + Outpaint Set — Quote tech record → single live sample (no retry).
 * Post-blocker vertical slice: T2I locked 1024×1024 so FLUX extents are positive.
 *
 * Usage:
 *   npx tsx scripts/wallpaper-outpaint-sample.mts --quote-only
 *   npx tsx scripts/wallpaper-outpaint-sample.mts --live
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
import { computeWallpaperOutpaintQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { isPng, readPngDimensions, decodePngRgba } from '../worker/src/skills/handlers/png-fit.ts';
import { computeOutpaintExtents } from '../worker/src/execute/image-fulfillment.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import {
  OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
  WALLPAPER_BASE_SIZE,
  WALLPAPER_T2I_SIZE,
  WALLPAPER_OUTPAINT_TARGET,
  WALLPAPER_SIZE_PACK,
} from '../worker/src/catalog/wallpaper-outpaint-contract.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/mobile-wallpaper-outpaint');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
/** Must cover Quote est (~USD 0.448). Prior FAIL used 0.35 (program breach) — do not reuse. */
const HARD_CAP_USD = 0.55;
const WALLPAPER_BRIEF =
  'Fictional soft aurora night wallpaper for a phone lock screen. Abstract gradients and gentle hills silhouette. No text, no logos, no people, no celebrity likeness, no trademarks.';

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
  if (!existsSync(COST_LEDGER)) return 1.49165;
  const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
    total_actual_provider_usd?: number;
  };
  return typeof body.total_actual_provider_usd === 'number'
    ? body.total_actual_provider_usd
    : 1.49165;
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
          crew: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
          note: entry.status,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number) {
  const q = computeWallpaperOutpaintQuote({ text: WALLPAPER_BRIEF });
  const est_platform_usd = +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(4);
  const expectedExtents = computeOutpaintExtents({
    srcWidth: WALLPAPER_BASE_SIZE.width,
    srcHeight: WALLPAPER_BASE_SIZE.height,
    targetWidth: WALLPAPER_OUTPAINT_TARGET.width,
    targetHeight: WALLPAPER_OUTPAINT_TARGET.height,
  });
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(4),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    outpaint_target: WALLPAPER_OUTPAINT_TARGET,
    t2i_size_seedream: WALLPAPER_T2I_SIZE,
    base_size_after_local_downscale: WALLPAPER_BASE_SIZE,
    expected_positive_extents: expectedExtents,
    size_pack: WALLPAPER_SIZE_PACK.map((s) => s.write_id),
    note:
      'TECH RECORD before paid call; 2048 Seedream → local 1024 → FLUX outpaint (not silent retry); hard_cap >= est',
  };
  assertSampleQuoteTechAllowsLive(record);
  if (!expectedExtents) {
    throw new Error('EXPECTED_EXTENTS_NULL_FOR_1024_BASE');
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[wallpaper-outpaint] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record, expectedExtents };
}

async function writeThumbnailLineage(outpaintPath: string, outpaintSha: string) {
  const thumbPath = join(OUT, 'preview-thumb.jpg');
  const webThumb = join(WEB_SAMPLES, 'wallpaper-outpaint-preview.jpg');
  await sharp(outpaintPath)
    .resize(540, 960, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(thumbPath);
  copyFileSync(thumbPath, webThumb);
  copyFileSync(outpaintPath, join(WEB_SAMPLES, 'wallpaper-outpaint.png'));
  copyFileSync(outpaintPath, join(WEB_SAMPLES, 'wallpaper-outpaint-preview.png'));
  const previewSha = sha256(readFileSync(thumbPath));
  const lineage = {
    source_artifact_sha256: outpaintSha,
    preview_sha256: previewSha,
    renderer: 'image_thumbnail' as const,
    renderer_version: 'sharp@cover-540x960',
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en:
      'Thumbnail derived from exact downloadable outpaint.png (cover crop); Markets downloads use the same PNG bytes.',
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);
  return { lineage, thumbPath, webThumb };
}

async function autoQa(
  files: {
    wallpaper: Uint8Array;
    outpaint: Uint8Array;
    sizes: Record<string, Uint8Array>;
  },
  expectedExtents: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  },
) {
  const wpDims = readPngDimensions(files.wallpaper);
  const opDims = readPngDimensions(files.outpaint);
  const checks: Record<string, boolean> = {
    WP_A1_wallpaper_png: isPng(files.wallpaper),
    WP_A2_outpaint_png: isPng(files.outpaint),
    WP_A3_wallpaper_1024:
      !!wpDims &&
      wpDims.width === WALLPAPER_BASE_SIZE.width &&
      wpDims.height === WALLPAPER_BASE_SIZE.height,
    WP_A4_outpaint_larger:
      !!wpDims &&
      !!opDims &&
      (opDims.width > wpDims.width || opDims.height > wpDims.height),
    WP_A5_outpaint_portrait: !!opDims && opDims.height > opDims.width,
    WP_A6_near_9_16: !!opDims && Math.abs(opDims.width / opDims.height - 9 / 16) < 0.12,
    WP_A7_positive_extents:
      expectedExtents.top + expectedExtents.bottom + expectedExtents.left + expectedExtents.right >
      0,
  };
  for (const spec of WALLPAPER_SIZE_PACK) {
    const bytes = files.sizes[spec.write_id];
    const dims = bytes ? readPngDimensions(bytes) : null;
    checks[`WP_A8_${spec.write_id}_png`] = !!bytes && isPng(bytes);
    checks[`WP_A9_${spec.write_id}_dims`] =
      !!dims && dims.width === spec.width && dims.height === spec.height;
  }

  // Outpaint added pixel area evidence (generative canvas grow).
  const srcArea = (wpDims?.width ?? 0) * (wpDims?.height ?? 0);
  const outArea = (opDims?.width ?? 0) * (opDims?.height ?? 0);
  const addedArea = Math.max(0, outArea - srcArea);
  checks.WP_B1_added_pixel_area = addedArea > srcArea * 0.2;

  // Edge continuity / anti-stretch: top margin must not match source top edge identically.
  let notSimpleStretch = true;
  let edgeSeamOk = true;
  let subjectNotStretched = true;
  try {
    if (wpDims && opDims) {
      const wp = await decodePngRgba(files.wallpaper);
      const op = await decodePngRgba(files.outpaint);
      const padTop = expectedExtents.top;
      if (padTop > 2) {
        let diff = 0;
        const samples = Math.min(32, wp.width, op.width);
        for (let i = 0; i < samples; i += 1) {
          const sx = Math.floor((i / samples) * wp.width);
          const dx = Math.floor((i / samples) * op.width);
          const si = (0 * wp.width + sx) * 4;
          const di = (1 * op.width + dx) * 4;
          diff +=
            Math.abs(wp.rgba[si]! - op.rgba[di]!) +
            Math.abs(wp.rgba[si + 1]! - op.rgba[di + 1]!) +
            Math.abs(wp.rgba[si + 2]! - op.rgba[di + 2]!);
        }
        notSimpleStretch = diff > 200;
      }
      // Seam continuity at blit boundary: adjacent rows should not hard-clip to solid teal pad mock.
      const seamY = Math.min(op.height - 2, padTop);
      if (seamY > 1) {
        let seamDiff = 0;
        const n = Math.min(24, op.width);
        for (let i = 0; i < n; i += 1) {
          const x = Math.floor((i / n) * op.width);
          const a = ((seamY - 1) * op.width + x) * 4;
          const b = (seamY * op.width + x) * 4;
          seamDiff +=
            Math.abs(op.rgba[a]! - op.rgba[b]!) +
            Math.abs(op.rgba[a + 1]! - op.rgba[b + 1]!) +
            Math.abs(op.rgba[a + 2]! - op.rgba[b + 2]!);
        }
        // Generative fill tends to blend; pure mock solid pad would be huge jump vs content.
        edgeSeamOk = seamDiff < 12_000;
      }
      // Subject aspect: center crop of source vs center of outpaint should not be bilinear-stretched vertically.
      const cy = Math.floor(wp.height / 2);
      const ox = expectedExtents.left;
      const oy = expectedExtents.top;
      let centerDiff = 0;
      const n = Math.min(16, wp.width);
      for (let i = 0; i < n; i += 1) {
        const x = Math.floor((i / n) * wp.width);
        const si = (cy * wp.width + x) * 4;
        const di = ((oy + cy) * op.width + (ox + x)) * 4;
        if (di + 2 < op.rgba.length) {
          centerDiff +=
            Math.abs(wp.rgba[si]! - op.rgba[di]!) +
            Math.abs(wp.rgba[si + 1]! - op.rgba[di + 1]!) +
            Math.abs(wp.rgba[si + 2]! - op.rgba[di + 2]!);
        }
      }
      // Center blit region should remain close to source (outpaint preserves subject).
      subjectNotStretched = centerDiff / Math.max(1, n) < 80;
    }
  } catch {
    notSimpleStretch = false;
    edgeSeamOk = false;
    subjectNotStretched = false;
  }
  checks.WP_B2_not_simple_edge_stretch = notSimpleStretch;
  checks.WP_B3_edge_seam_continuity = edgeSeamOk;
  checks.WP_B4_subject_center_preserved = subjectNotStretched;

  // Lock-screen safe zone: top/bottom 12% should not be empty solid black (content present).
  let safeZoneOk = false;
  try {
    if (opDims) {
      const op = await decodePngRgba(files.outpaint);
      const band = Math.max(4, Math.floor(op.height * 0.12));
      let lit = 0;
      const sample = Math.min(40, op.width);
      for (const y of [2, band - 2, op.height - band + 2, op.height - 3]) {
        for (let i = 0; i < sample; i += 1) {
          const x = Math.floor((i / sample) * op.width);
          const idx = (y * op.width + x) * 4;
          lit += (op.rgba[idx]! + op.rgba[idx + 1]! + op.rgba[idx + 2]!) / 3;
        }
      }
      safeZoneOk = lit / (sample * 4) > 8;
    }
  } catch {
    safeZoneOk = false;
  }
  checks.WP_B5_lockscreen_safe_zone_content = safeZoneOk;

  // Duplicate / identical artifact check across pack.
  const hashes = [
    sha256(files.wallpaper),
    sha256(files.outpaint),
    ...WALLPAPER_SIZE_PACK.map((s) => (files.sizes[s.write_id] ? sha256(files.sizes[s.write_id]!) : '')),
  ].filter(Boolean);
  checks.WP_B6_no_duplicate_hashes = new Set(hashes).size === hashes.length;

  // Safety/IP: prompt was fiction-only (asserted by brief); magic PNG header already checked.
  checks.WP_B7_safety_brief_fiction =
    /no (text|logos|people|celebrity|trademark)/i.test(WALLPAPER_BRIEF) &&
    /fictional/i.test(WALLPAPER_BRIEF);

  return {
    checks,
    wpDims,
    opDims,
    added_pixel_area: addedArea,
    expected_extents: expectedExtents,
    pass: Object.values(checks).every(Boolean),
  };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });
  const spent = loadPriorSpent();
  const { q, record, expectedExtents } = writeQuoteTechRecord(spent);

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
  process.env.BTAI_WALLPAPER_HARD_CAP_USD = String(HARD_CAP_USD);

  const draft = await getDraftCatalog(db, { environment: 'test' });
  const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral wallpaper-outpaint live sample (post-1024-lock)');

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
    { text: WALLPAPER_BRIEF },
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(
    `[wallpaper-outpaint] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} hard_cap=${HARD_CAP_USD}`,
  );

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: WALLPAPER_BRIEF });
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
          crew_id: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
          quote_id: quote.id,
          task_id: finalTask.id,
          status: 'FAIL',
          error: err,
          mock_or_live: 'live',
          no_retry: true,
          post_blocker_slice: true,
          executable_remains: false,
        },
        null,
        2,
      ) + '\n',
    );
    appendLedger({
      id: `wallpaper-outpaint-post1024-${new Date().toISOString()}`,
      crew: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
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
      note: 'Post-1024-lock vertical slice FAIL; Release; no retry; executable:false',
    });
    console.error('[wallpaper-outpaint] FAIL', err);
    process.exit(1);
  }

  const succeeded = await db
    .prepare(
      `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
    )
    .bind(finalTask.id)
    .first<{ payload_json: string }>();
  const payload = succeeded?.payload_json
    ? (JSON.parse(succeeded.payload_json) as {
        provider_cost_usd?: number;
        outpaint_extents?: {
          top: number;
          bottom: number;
          left: number;
          right: number;
        };
      })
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

  let wallpaper: Uint8Array | null = null;
  let outpaint: Uint8Array | null = null;
  const sizes: Record<string, Uint8Array> = {};
  const hashes: Record<string, string> = {};

  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const buf = new Uint8Array(await obj.arrayBuffer());
    const name = row.object_key.split('/').pop() || 'artifact.png';
    writeFileSync(join(OUT, name), buf);
    hashes[name] = sha256(buf);
    if (name === 'wallpaper.png') wallpaper = buf;
    else if (name === 'outpaint.png') outpaint = buf;
    else if (name.startsWith('size-')) sizes[name] = buf;
  }

  if (!wallpaper || !outpaint) throw new Error('WALLPAPER_ARTIFACTS_MISSING');
  const qa = await autoQa({ wallpaper, outpaint, sizes }, expectedExtents);
  const { lineage } = await writeThumbnailLineage(join(OUT, 'outpaint.png'), hashes['outpaint.png']!);

  copyFileSync(join(OUT, 'wallpaper.png'), join(WEB_SAMPLES, 'wallpaper-base.png'));
  copyFileSync(join(OUT, 'outpaint.png'), join(WEB_SAMPLES, 'wallpaper-outpaint.png'));
  for (const spec of WALLPAPER_SIZE_PACK) {
    if (existsSync(join(OUT, spec.write_id))) {
      copyFileSync(join(OUT, spec.write_id), join(WEB_SAMPLES, `wallpaper-${spec.write_id}`));
    }
  }

  const manifest = {
    crew_id: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
    crew_version: 'v1.0',
    generated_at: new Date().toISOString(),
    input_rights_note: 'Fictional aurora wallpaper brief — no third-party IP / people / brands.',
    prompt_summary: WALLPAPER_BRIEF.slice(0, 160),
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live',
    post_blocker_slice: true,
    base_size_locked: WALLPAPER_BASE_SIZE,
    outpaint_target: WALLPAPER_OUTPAINT_TARGET,
    outpaint_extents: payload.outpaint_extents ?? {
      top: expectedExtents.top,
      bottom: expectedExtents.bottom,
      left: expectedExtents.left,
      right: expectedExtents.right,
    },
    dims: { wallpaper: qa.wpDims, outpaint: qa.opDims },
    added_pixel_area: qa.added_pixel_area,
    artifacts: Object.keys(hashes).map((n) => `design/official-crews/mobile-wallpaper-outpaint/${n}`),
    hashes,
    preview_lineage: lineage,
    quality: {
      ...qa.checks,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/wallpaper-outpaint.png',
      '/crew-samples/wallpaper-outpaint-preview.png',
      '/crew-samples/wallpaper-outpaint-preview.jpg',
      '/crew-samples/wallpaper-base.png',
      '/crew-samples/wallpaper-outpaint.png',
      ...WALLPAPER_SIZE_PACK.map((s) => `/crew-samples/wallpaper-${s.write_id}`),
    ],
    ui_replaced: false,
    no_retry: true,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `wallpaper-outpaint-post1024-${new Date().toISOString()}`,
    crew: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Post-1024-lock Wallpaper+FLUX outpaint+size pack; no retry; publish only after independent review',
  });

  console.log('[wallpaper-outpaint] cost_usd=', cost, 'qa=', qa);
  console.log('[wallpaper-outpaint] sha256 outpaint=', hashes['outpaint.png']);
  console.log('[wallpaper-outpaint] preview_lineage', lineage.renderer, lineage.preview_sha256.slice(0, 16));
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
