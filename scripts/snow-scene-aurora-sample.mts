#!/usr/bin/env npx tsx
/**
 * Snow Scene Short — NEW vertical slice (aurora landscape, no people).
 * Not a retry of prior moderation fails. Single paid I2V only.
 *
 * Source: first-party wallpaper aurora (rights-clear; no humans/brands).
 * Avoided: design/snow/* photos with people; prior FAIL sources.
 *
 * Usage:
 *   npx tsx scripts/snow-scene-aurora-sample.mts --quote-only
 *   VIDEO_PROCESSOR_HTTP_URL=http://127.0.0.1:8791 npx tsx scripts/snow-scene-aurora-sample.mts --live
 */
import { createHash } from 'node:crypto';
import { execSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeSnowQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import { PLATFORM_ASSET_SNOW_BGM } from '../worker/src/media/video-process-runtime.ts';
import { sniffMp4HasAvTracks } from '../worker/src/media/video-process-runtime.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/snow-scene-short');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const SOURCE = join(OUT, 'source-aurora-1080x1920.jpg');
const BGM = join(root, 'design/snow/music.mp3');
const CREW_ID = 'official.snow-scene-short';
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.9;
const HTTP_URL = (
  process.env.VIDEO_PROCESSOR_HTTP_URL ||
  process.env.SNOW_MUX_HTTP_URL ||
  'http://127.0.0.1:8791'
).replace(/\/$/, '');

const args = new Set(process.argv.slice(2));
const quoteOnly = args.has('--quote-only');
const live = args.has('--live');

function sha256(bytes: Uint8Array | Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function loadRunwareKey(): string {
  if (process.env.RUNWARE_API_KEY?.trim()) return process.env.RUNWARE_API_KEY.trim();
  for (const file of ['.dev.vars', '.env'] as const) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.startsWith('RUNWARE_API_KEY=')) continue;
      let v = t.slice('RUNWARE_API_KEY='.length).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (v) return v;
    }
  }
  throw new Error('RUNWARE_API_KEY_MISSING');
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
        next_planned: { crew: CREW_ID, note: entry.status },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTech(spent: number) {
  const q = computeSnowQuote();
  const est_platform_usd = +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(6);
  const record = {
    at: new Date().toISOString(),
    crew: CREW_ID,
    slice: 'aurora-infra-fixed-2026-08-02',
    not_retry_of_prior_fail: true,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    resolution: '480p',
    duration_target_sec: '4-6',
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(6),
    projected_total_if_est: +(spent + est_platform_usd).toFixed(6),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    source: 'design/official-crews/snow-scene-short/source-aurora-1080x1920.jpg',
    source_provenance: 'design/official-crews/snow-scene-short/source-provenance.json',
    note: 'TECH RECORD; new aurora source; 1 sample; no model swap; no multi-seed; no retry',
  };
  assertSampleQuoteTechAllowsLive(record);
  if (!record.within_batch_if_hard_cap) {
    throw new Error('BATCH_CEILING_PROJECTED_EXCEEDED');
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[snow-aurora] TECH RECORD:', JSON.stringify(record, null, 2));
  return { q, record };
}

function psnrBetween(refPath: string, cmpPath: string): number | null {
  try {
    // Scale both to cmp dimensions so portrait I2V vs square end-scene still measures.
    const dims = execSync(
      `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "${cmpPath}"`,
      { encoding: 'utf8' },
    )
      .trim()
      .split(',');
    const w = Number(dims[0]);
    const h = Number(dims[1]);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 8 || h < 8) return null;
    const filt = `[0:v]scale=${w}:${h}:flags=bicubic,setsar=1[a];[1:v]scale=${w}:${h}:flags=bicubic,setsar=1[b];[a][b]psnr`;
    const out = execSync(
      `ffmpeg -hide_banner -i "${refPath}" -i "${cmpPath}" -lavfi "${filt}" -f null - 2>&1`,
      { encoding: 'utf8' },
    );
    const m = /average:([0-9.]+)/.exec(out);
    return m ? Number(m[1]) : null;
  } catch (err) {
    const text =
      err instanceof Error && 'stdout' in err
        ? String((err as { stdout?: string }).stdout)
        : err instanceof Error && 'stderr' in err
          ? String((err as { stderr?: string }).stderr)
          : String(err);
    const m = /average:([0-9.]+)/.exec(text);
    return m ? Number(m[1]) : null;
  }
}

function extractFrame(mp4: string, outJpg: string, atSec: number): boolean {
  try {
    execSync(`ffmpeg -y -ss ${atSec} -i "${mp4}" -frames:v 1 -q:v 2 "${outJpg}"`, {
      stdio: 'pipe',
    });
    return existsSync(outJpg);
  } catch {
    return false;
  }
}

function extractPoster(mp4: string, outJpg: string): boolean {
  try {
    execSync(`ffmpeg -y -ss 0.5 -i "${mp4}" -frames:v 1 -q:v 4 "${outJpg}"`, { stdio: 'pipe' });
    return existsSync(outJpg);
  } catch {
    return false;
  }
}

function ffprobe(mp4: string): {
  duration: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  streams: string;
} {
  const streams = execSync(
    `ffprobe -v error -show_entries stream=codec_type,codec_name,width,height -of csv=p=0 "${mp4}"`,
    { encoding: 'utf8' },
  ).trim();
  const duration = Number(
    execSync(
      `ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "${mp4}"`,
      { encoding: 'utf8' },
    ).trim(),
  );
  const w = /video,(\w+),(\d+),(\d+)/.exec(streams.replace(/\n/g, '|'));
  // csv: h264,video,864,496 OR codec_type first depending on -show_entries order
  let width: number | null = null;
  let height: number | null = null;
  for (const line of streams.split('\n')) {
    const parts = line.split(',');
    if (parts.includes('video') || parts[1] === 'video' || parts[0] === 'h264') {
      const nums = parts.map(Number).filter((n) => Number.isFinite(n) && n > 16);
      if (nums.length >= 2) {
        width = nums[nums.length - 2]!;
        height = nums[nums.length - 1]!;
      }
    }
  }
  // fallback parse width,height from any line with video
  const wh = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      mp4,
    ],
    { encoding: 'utf8' },
  );
  if (wh.status === 0 && wh.stdout.trim()) {
    const [ww, hh] = wh.stdout.trim().split(',').map(Number);
    if (ww) width = ww;
    if (hh) height = hh;
  }
  return {
    duration: Number.isFinite(duration) ? duration : null,
    width,
    height,
    hasAudio: /audio/.test(streams),
    streams,
  };
}

/** Frame-to-frame mean absolute difference — proves temporal change (snow/aurora motion). */
function meanFrameDiff(mp4: string): number | null {
  try {
    const out = execSync(
      `ffmpeg -i "${mp4}" -vf "select='not(mod(n\\,5))',scale=160:90,format=gray" -vsync vfr -f rawvideo - 2>/dev/null`,
      { encoding: 'buffer', maxBuffer: 50 * 1024 * 1024 },
    ) as Buffer;
    const frameSize = 160 * 90;
    const nFrames = Math.floor(out.byteLength / frameSize);
    if (nFrames < 3) return null;
    let sum = 0;
    let pairs = 0;
    for (let i = 1; i < nFrames; i += 1) {
      const a = out.subarray((i - 1) * frameSize, i * frameSize);
      const b = out.subarray(i * frameSize, (i + 1) * frameSize);
      let diff = 0;
      for (let p = 0; p < frameSize; p += 1) diff += Math.abs(a[p]! - b[p]!);
      sum += diff / frameSize;
      pairs += 1;
    }
    return pairs ? sum / pairs : null;
  } catch {
    return null;
  }
}

async function main() {
  const spent = loadPriorSpent();
  const { q, record } = writeQuoteTech(spent);

  if (quoteOnly || !live) {
    console.log('[snow-aurora] Quote-only complete. Re-run with --live for single paid sample.');
    process.exit(0);
  }

  if (!existsSync(SOURCE)) throw new Error('SOURCE_MISSING');
  const runwareKey = loadRunwareKey();

  // Optional mux server — defer OK if down
  const health = await fetch(`${HTTP_URL}/health`).catch(() => null);
  const muxAvailable = Boolean(health?.ok);
  console.log(`[snow-aurora] video-processor health=${muxAvailable} url=${HTTP_URL}`);

  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    RUNWARE_API_KEY: runwareKey,
    VIDEO_PROCESSOR_HTTP_URL: muxAvailable ? HTTP_URL : undefined,
  });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });
  process.env.BTAI_SAMPLE_SPENT_USD = String(spent);

  // Ephemeral executable for this sample only (catalog seed remains false until PASS publish).
  const draftCat = await getDraftCatalog(db, { environment: 'test' });
  const crew = draftCat.payload.crews.find((c) => c.id === CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  await replaceDraftCatalog(db, draftCat.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral snow aurora live sample');

  if (existsSync(BGM)) {
    await env.ASSETS.put(PLATFORM_ASSET_SNOW_BGM, readFileSync(BGM), {
      httpMetadata: { contentType: 'audio/mpeg' },
    });
  }

  const jpg = readFileSync(SOURCE);
  const sourceSha = sha256(jpg);
  const assetId = `asset_snow_aurora_${crypto.randomUUID().slice(0, 8)}`;
  const objectKey = `users/test-user-1/assets/${assetId}.jpg`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
       VALUES (?, 'test-user-1', ?, 'image/jpeg', ?, 'ready', ?)`,
    )
    .bind(assetId, objectKey, jpg.byteLength, now)
    .run();
  await env.ASSETS.put(objectKey, jpg);

  const input = {
    asset_ids: [assetId],
    text: 'Transform this aurora winter landscape into a ~5s snowy atmosphere short. Dynamic falling snow and subtle aurora motion. No people. No face-lock claim.',
  };

  const quote = await createQuote(db, 'test-user-1', 'crew', CREW_ID, input, 'test');
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(`[snow-aurora] Quote ${quote.id} max_reserved=${quote.max_reserved_credits}`);

  const task = await createTaskFromQuote(env, 'test-user-1', quote.id, input);
  await getInlineTaskQueue().drain();
  const finalTask = (await getTask(db, 'test-user-1', task.id)) ?? task;

  const failEvent = await db
    .prepare(
      `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.failed' LIMIT 1`,
    )
    .bind(finalTask.id)
    .first<{ payload_json: string }>();

  if (finalTask.status !== 'succeeded') {
    // Default 0: infra/pre-I2V fails must not invent provider spend.
    let partialCost = 0;
    const stepUsageFail = await db
      .prepare(
        `SELECT provider_usage_json FROM task_steps WHERE task_id = ? AND step_order = 1 LIMIT 1`,
      )
      .bind(finalTask.id)
      .first<{ provider_usage_json: string | null }>();
    if (stepUsageFail?.provider_usage_json) {
      try {
        const u = JSON.parse(stepUsageFail.provider_usage_json) as { provider_cost_usd?: number };
        if (typeof u.provider_cost_usd === 'number') partialCost = u.provider_cost_usd;
      } catch {
        /* keep */
      }
    }
    const failPayload = failEvent?.payload_json || finalTask.status;
    const moderation = /moderat|invalidProviderContent|content/i.test(String(failPayload));
    const verdict = moderation ? 'FAIL_CONTENT_MODERATION' : 'FAIL_PROVIDER';
    writeFileSync(
      join(OUT, 'manifest.json'),
      JSON.stringify(
        {
          crew_id: CREW_ID,
          slice: 'aurora-infra-fixed-2026-08-02',
          not_retry_of_prior_fail: true,
          infra_preflight: { video_processor_health: muxAvailable, url: HTTP_URL },
          source: 'source-aurora-1080x1920.jpg',
          source_sha256: sourceSha,
          quote_id: quote.id,
          task_id: finalTask.id,
          max_reserved_credits: q.max_reserved_credits,
          hard_cap_usd: HARD_CAP_USD,
          actual_provider_cost_usd_partial_est: Math.min(partialCost, HARD_CAP_USD),
          actual_provider_cost_usd: Math.min(partialCost, HARD_CAP_USD),
          runware_called: partialCost > 0,
          mock_or_live: 'live_failed',
          quality_verdict: verdict,
          released_reserved: true,
          ui_replaced: false,
          no_retry: true,
          executable_remains: false,
          error: String(failPayload).slice(0, 800),
        },
        null,
        2,
      ) + '\n',
    );
    appendLedger({
      id: `snow-aurora-infra-fixed-${new Date().toISOString()}`,
      crew: CREW_ID,
      at: new Date().toISOString(),
      quote_credits: q.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: Math.min(partialCost, HARD_CAP_USD),
      quote_id: quote.id,
      task_id: finalTask.id,
      status: verdict,
      note: 'Aurora infra-fixed single-shot FAIL; Release; no retry',
    });
    console.error('[snow-aurora] FAIL', verdict, String(failPayload).slice(0, 400));
    process.exit(1);
  }

  // Success path
  const succeeded = await db
    .prepare(
      `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
    )
    .bind(finalTask.id)
    .first<{ payload_json: string }>();
  const payload = succeeded?.payload_json
    ? (JSON.parse(succeeded.payload_json) as {
        mux_deferred?: boolean;
        provider_cost_usd?: number;
      })
    : {};

  const artifactId = finalTask.output_artifact_ids?.[0];
  if (!artifactId) throw new Error('NO_ARTIFACT');
  const art = await db
    .prepare(
      `SELECT v.object_key FROM artifact_versions v WHERE v.artifact_id = ? ORDER BY v.version DESC LIMIT 1`,
    )
    .bind(artifactId)
    .first<{ object_key: string }>();
  const obj = art?.object_key ? await env.ASSETS.get(art.object_key) : null;
  if (!obj) throw new Error('ARTIFACT_BYTES_MISSING');
  const bytes = Buffer.from(await obj.arrayBuffer());

  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });
  const mp4Path = join(OUT, 'sample.mp4');
  writeFileSync(mp4Path, bytes);
  copyFileSync(mp4Path, join(WEB_SAMPLES, 'snow-scene-sample.mp4'));

  const posterPath = join(OUT, 'poster.jpg');
  if (!extractPoster(mp4Path, posterPath)) throw new Error('POSTER_EXTRACT_FAILED');
  copyFileSync(posterPath, join(WEB_SAMPLES, 'snow-scene-poster.jpg'));
  // preview URL aliases poster (byte-identical dedupe)

  const firstFrame = join(OUT, 'first-frame.jpg');
  const lastFrame = join(OUT, 'last-frame.jpg');
  const endScenePath = join(OUT, 'end-scene.png');
  const probe = ffprobe(mp4Path);
  const firstOk = extractFrame(mp4Path, firstFrame, 0.15);
  const lastAt =
    probe.duration != null && Number.isFinite(probe.duration)
      ? Math.max(0.1, Math.min(probe.duration - 0.25, probe.duration * 0.9))
      : 4.5;
  let lastOk = extractFrame(mp4Path, lastFrame, lastAt);
  if (!lastOk && probe.duration != null) {
    lastOk = extractFrame(mp4Path, lastFrame, Math.max(0.1, probe.duration - 0.5));
  }

  const endSceneObj = await env.ASSETS.get(
    `users/test-user-1/artifacts/${finalTask.id}/end-scene.png`,
  );
  let hasEndScene = false;
  if (endSceneObj) {
    writeFileSync(endScenePath, Buffer.from(await endSceneObj.arrayBuffer()));
    hasEndScene = true;
  }

  const sourceVsFirst =
    firstOk && existsSync(firstFrame) ? psnrBetween(SOURCE, firstFrame) : null;
  const endVsLast =
    hasEndScene && lastOk && existsSync(lastFrame)
      ? psnrBetween(endScenePath, lastFrame)
      : null;
  const frameDiff = meanFrameDiff(mp4Path);

  const sniff = sniffMp4HasAvTracks(new Uint8Array(bytes));
  const muxDeferred = payload.mux_deferred === true || !probe.hasAudio;
  const durationOk = probe.duration != null && probe.duration >= 4 && probe.duration <= 6.5;
  // 480p preset: shorter side or height near 480 (portrait may be 480-wide)
  const heightOk =
    probe.height == null ||
    probe.height <= 540 ||
    (probe.width != null && Math.min(probe.width, probe.height) <= 540);
  const ftypOk = bytes.includes(Buffer.from('ftyp'));
  const psnrFirstOk = sourceVsFirst != null && sourceVsFirst >= 15;
  const psnrLastOk = hasEndScene
    ? endVsLast != null && endVsLast >= 12
    : true; // don't invent metric
  const temporalOk =
    !hasEndScene
      ? frameDiff != null && frameDiff >= 1.5 // mean MAD on downscaled frames
      : true;
  const motionOk = frameDiff != null && frameDiff >= 1.0;
  const sizeOk = bytes.byteLength >= 50_000;

  let providerCost =
    typeof payload.provider_cost_usd === 'number' ? payload.provider_cost_usd : 0;
  const stepUsage = await db
    .prepare(
      `SELECT provider_usage_json FROM task_steps WHERE task_id = ? AND step_order = 1 LIMIT 1`,
    )
    .bind(finalTask.id)
    .first<{ provider_usage_json: string | null }>();
  if (stepUsage?.provider_usage_json) {
    try {
      const u = JSON.parse(stepUsage.provider_usage_json) as { provider_cost_usd?: number };
      if (typeof u.provider_cost_usd === 'number') providerCost = u.provider_cost_usd;
    } catch {
      /* keep */
    }
  }

  const checks: Record<string, boolean> = {
    SNOW_A1_ftyp: ftypOk,
    SNOW_A2_size: sizeOk,
    SNOW_A3_duration_4_6: durationOk,
    SNOW_A4_480p_preset: heightOk,
    SNOW_A5_decode_streams: /video/.test(probe.streams),
    SNOW_A6_psnr_first_ge_15: psnrFirstOk,
    SNOW_A7_psnr_last_or_temporal: hasEndScene ? psnrLastOk : temporalOk,
    SNOW_A8_motion_frame_diff: motionOk,
    SNOW_A9_audio_honest: muxDeferred ? true : probe.hasAudio && sniff.has_audio,
    SNOW_A10_sniff_video: sniff.has_video,
  };
  // If we claim BGM, require audio stream
  if (!muxDeferred) {
    checks.SNOW_A11_bgm_audio_stream = probe.hasAudio && sniff.has_audio;
  }

  const autoPass = Object.values(checks).every(Boolean);
  const mp4Sha = sha256(bytes);
  const posterSha = sha256(readFileSync(posterPath));
  const lineage = {
    source_artifact_sha256: mp4Sha,
    preview_sha256: posterSha,
    renderer: 'video_frame_extract' as const,
    renderer_version: 'ffmpeg@frame-0.5s',
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en: muxDeferred
      ? 'Poster from exact downloadable sample.mp4; preview is SILENT (mux deferred).'
      : 'Poster from exact downloadable sample.mp4 with verified audio track.',
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);

  const manifest = {
    crew_id: CREW_ID,
    slice: 'aurora-infra-fixed-2026-08-02',
    not_retry_of_prior_fail: true,
    infra_preflight: { video_processor_health: muxAvailable, url: HTTP_URL },
    product_name: 'Snow Scene Short',
    crew_version: 'v1.1',
    generated_at: new Date().toISOString(),
    input_rights_note:
      'First-party aurora wallpaper (mobile-wallpaper-outpaint size-1080x1920) converted to JPEG — no people/brands; see source-provenance.json.',
    prompt_summary: input.text,
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: providerCost,
    mock_or_live: 'live',
    silent: muxDeferred,
    mux_deferred: muxDeferred,
    has_audio: probe.hasAudio,
    source_sha256: sourceSha,
    media_probe: probe,
    quality_metrics: {
      psnr_source_vs_first: sourceVsFirst,
      psnr_end_vs_last: endVsLast,
      has_canonical_end_scene: hasEndScene,
      mean_frame_diff_gray160x90: frameDiff,
      width: probe.width,
      height: probe.height,
      duration_sec: probe.duration,
    },
    artifact_hash: {
      'sample.mp4': mp4Sha,
      'poster.jpg': posterSha,
      'source-aurora-1080x1920.jpg': sourceSha,
    },
    preview_lineage: lineage,
    quality: {
      ...checks,
      automated_pass: autoPass,
      independent_review: 'pending',
      verdict: autoPass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/snow-scene-sample.mp4',
      '/crew-samples/snow-scene-poster.jpg',
      '/crew-samples/snow-scene-poster.jpg',
    ],
    no_retry: true,
    face_lock_guaranteed: false,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `snow-aurora-infra-fixed-${new Date().toISOString()}`,
    crew: CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: providerCost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: autoPass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: `Aurora infra-fixed single-shot; mux_deferred=${muxDeferred}; vp_health=${muxAvailable}; no retry`,
  });

  console.log('[snow-aurora] cost=', providerCost, 'checks=', checks, 'metrics=', manifest.quality_metrics);
  console.log('[snow-aurora] sha256 mp4=', mp4Sha);
  if (!autoPass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
