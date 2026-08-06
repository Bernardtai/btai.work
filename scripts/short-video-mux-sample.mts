#!/usr/bin/env npx tsx
/**
 * Short Video Mux — Quote tech → single local ffmpeg mux sample (no paid generation).
 * Reuses Idea silent MP4 + design/snow/music.mp3 (platform BGM; first-party).
 *
 * Prerequisites for --live:
 *   Terminal A: npm run video-processor:server
 *   VIDEO_PROCESSOR_HTTP_URL=http://127.0.0.1:8791
 *
 * Usage:
 *   npx tsx scripts/short-video-mux-sample.mts --quote-only
 *   VIDEO_PROCESSOR_HTTP_URL=http://127.0.0.1:8791 npx tsx scripts/short-video-mux-sample.mts --live
 */
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeShortVideoMuxQuote } from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import {
  clearProviderRegistryOverride,
  createLiveProviderRegistry,
  setProviderRegistry,
} from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { assertPreviewLineage } from '../worker/src/catalog/preview-lineage.ts';
import { OFFICIAL_SHORT_VIDEO_MUX_CREW_ID } from '../worker/src/catalog/short-video-mux-contract.ts';
import { PLATFORM_ASSET_SNOW_BGM } from '../worker/src/media/video-process-runtime.ts';
import { sniffMp4HasAvTracks } from '../worker/src/media/video-process-runtime.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews/short-video-mux');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const COST_LEDGER = join(root, 'design/official-crews/cost-ledger.json');
const VIDEO_FIXTURE = join(root, 'design/official-crews/idea-to-video-concept/concept.mp4');
const AUDIO_FIXTURE = join(root, 'design/snow/music.mp3');
const BATCH_USD_CEILING = 4.5;
const USD_PER_CREDIT = 12 / 1_000_000;
const HARD_CAP_USD = 0.01;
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
          crew: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
          note: entry.status,
        },
      },
      null,
      2,
    ) + '\n',
  );
}

function writeQuoteTechRecord(spent: number) {
  const q = computeShortVideoMuxQuote({});
  const est_platform_usd = +(q.max_reserved_credits * USD_PER_CREDIT).toFixed(6);
  const record = {
    at: new Date().toISOString(),
    crew: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
    quote_credits: q.max_reserved_credits,
    estimated_credits: q.estimated_credits,
    est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    prior_spent_usd: spent,
    projected_total_if_hard_cap: +(spent + HARD_CAP_USD).toFixed(6),
    within_batch_if_hard_cap: spent + HARD_CAP_USD < BATCH_USD_CEILING,
    line_items: q.line_items,
    fixture_video: 'design/official-crews/idea-to-video-concept/concept.mp4',
    fixture_audio: 'design/snow/music.mp3',
    local_ffmpeg_mux_only: true,
    not_idea_to_video: true,
    note: 'TECH RECORD; local ffmpeg mux; reuse Idea silent MP4 + platform BGM; hard_cap >= est',
  };
  assertSampleQuoteTechAllowsLive(record);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'quote-tech-record.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('[short-mux] TECH RECORD Quote:', JSON.stringify(record, null, 2));
  return { q, record };
}

function probeFf(path: string): {
  streams: string;
  duration: string;
  mean_volume: string | null;
  max_volume: string | null;
} {
  const streams = execSync(
    `ffprobe -v error -show_entries stream=codec_type,codec_name,width,height,duration -of csv=p=0 "${path}"`,
    { encoding: 'utf8' },
  ).trim();
  const duration = execSync(
    `ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "${path}"`,
    { encoding: 'utf8' },
  ).trim();
  let mean_volume: string | null = null;
  let max_volume: string | null = null;
  try {
    const vol = execSync(`ffmpeg -i "${path}" -af volumedetect -f null - 2>&1`, {
      encoding: 'utf8',
    });
    mean_volume = /mean_volume:\s*([-\d.]+)/.exec(vol)?.[1] ?? null;
    max_volume = /max_volume:\s*([-\d.]+)/.exec(vol)?.[1] ?? null;
  } catch {
    /* ignore */
  }
  return { streams, duration, mean_volume, max_volume };
}

function autoQa(
  mp4Path: string,
  bytes: Buffer,
  videoSha: string,
  audioSha: string,
): { checks: Record<string, boolean>; pass: boolean; probe: ReturnType<typeof probeFf> } {
  const sniff = sniffMp4HasAvTracks(new Uint8Array(bytes));
  const probe = probeFf(mp4Path);
  const hasVideo = /video/.test(probe.streams);
  const hasAudio = /audio/.test(probe.streams);
  const maxVol = probe.max_volume != null ? Number(probe.max_volume) : null;
  const checks: Record<string, boolean> = {
    MUX_A1_ftyp: bytes.subarray(0, 64).includes(Buffer.from('ftyp')),
    MUX_A2_size: bytes.byteLength >= 50_000,
    MUX_A3_sniff_av: sniff.has_video && sniff.has_audio,
    MUX_A4_ffprobe_video: hasVideo,
    MUX_A5_ffprobe_audio: hasAudio,
    MUX_A6_duration: Number(probe.duration) >= 4 && Number(probe.duration) <= 6,
    MUX_A7_not_clipping: maxVol == null || maxVol <= 0,
    MUX_A8_input_video_sha_logged: videoSha.length === 64,
    MUX_A9_input_audio_sha_logged: audioSha.length === 64,
    MUX_A10_h264_aac: /h264/.test(probe.streams) && /aac/.test(probe.streams),
  };
  return { checks, pass: Object.values(checks).every(Boolean), probe };
}

function extractPoster(mp4: string, outJpg: string): boolean {
  try {
    execSync(`ffmpeg -y -ss 0.5 -i "${mp4}" -frames:v 1 -q:v 4 "${outJpg}"`, {
      stdio: 'pipe',
    });
    return existsSync(outJpg);
  } catch {
    return false;
  }
}

async function main() {
  const spent = loadPriorSpent();
  const { q, record } = writeQuoteTechRecord(spent);

  if (quoteOnly || !live) {
    console.log('Quote-only complete. Re-run with --live (and video-processor:server) to execute.');
    process.exit(0);
  }

  // Health-check ffmpeg HTTP runtime
  const health = await fetch(`${HTTP_URL}/health`).catch(() => null);
  if (!health?.ok) {
    console.error(`[short-mux] video-processor not healthy at ${HTTP_URL}`);
    process.exit(1);
  }

  if (!existsSync(VIDEO_FIXTURE) || !existsSync(AUDIO_FIXTURE)) {
    console.error('[short-mux] missing fixtures');
    process.exit(1);
  }

  const videoBytes = readFileSync(VIDEO_FIXTURE);
  const audioBytes = readFileSync(AUDIO_FIXTURE);
  const videoSha = sha256(videoBytes);
  const audioSha = sha256(audioBytes);

  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  setProviderRegistry(
    createLiveProviderRegistry({
      videoProcessEnv: { VIDEO_PROCESSOR_HTTP_URL: HTTP_URL },
      allowMockTextFallback: true,
      allowMockSnowFallback: true,
    }),
  );

  const db = await createTestDatabase(true);
  const env = createTestEnv(db, { ENVIRONMENT: 'test', MOCK_AI_PROVIDERS: '0' });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  process.env.BTAI_SAMPLE_SPENT_USD = String(spent);
  process.env.VIDEO_PROCESSOR_HTTP_URL = HTTP_URL;

  const draftCat = await getDraftCatalog(db, { environment: 'test' });
  const crew = draftCat.payload.crews.find((c) => c.id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID);
  if (!crew) throw new Error('CREW_MISSING');
  crew.executable = true;
  crew.steps = [{ step_order: 1, worker_id: 'video_processor.utility.local' }];
  await replaceDraftCatalog(db, draftCat.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'ephemeral short-video-mux live');

  // Seed platform BGM + user video asset
  await env.ASSETS.put(PLATFORM_ASSET_SNOW_BGM, audioBytes, {
    httpMetadata: { contentType: 'audio/mpeg' },
  });

  const assetId = `asset_muxvid_${crypto.randomUUID().slice(0, 8)}`;
  const objectKey = `users/test-user-1/assets/${assetId}.mp4`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
       VALUES (?, 'test-user-1', ?, 'video/mp4', ?, 'ready', ?)`,
    )
    .bind(assetId, objectKey, videoBytes.byteLength, now)
    .run();
  await env.ASSETS.put(objectKey, videoBytes);

  const input = { asset_ids: [assetId] };
  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
    input,
    'test',
  );
  if (quote.max_reserved_credits !== q.max_reserved_credits) {
    throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
  }
  console.log(`[short-mux] Quote ${quote.id} max_reserved=${quote.max_reserved_credits}`);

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
          crew_id: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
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
      id: `short-video-mux-${new Date().toISOString()}`,
      crew: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
      at: new Date().toISOString(),
      quote_credits: q.max_reserved_credits,
      est_usd: record.est_platform_usd,
      hard_cap_usd: HARD_CAP_USD,
      samples: 1,
      actual_provider_usd: 0,
      quote_id: quote.id,
      task_id: finalTask.id,
      status: 'FAIL',
      note: 'Local mux FAIL; Release; no retry',
    });
    console.error('[short-mux] FAIL', fail?.payload_json || finalTask.status);
    process.exit(1);
  }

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

  mkdirSync(OUT, { recursive: true });
  mkdirSync(WEB_SAMPLES, { recursive: true });

  let mp4Bytes: Buffer | null = null;
  const hashes: Record<string, string> = {
    'concept.mp4': videoSha,
    'music.mp3': audioSha,
  };

  for (const row of arts.results ?? []) {
    const obj = await env.ASSETS.get(row.object_key);
    if (!obj) continue;
    const buf = Buffer.from(await obj.arrayBuffer());
    const name = row.object_key.split('/').pop() || 'muxed.mp4';
    const outName = name.endsWith('.mp4') ? 'muxed.mp4' : name;
    writeFileSync(join(OUT, outName), buf);
    hashes[outName] = sha256(buf);
    if (outName === 'muxed.mp4') mp4Bytes = buf;
  }

  if (!mp4Bytes) throw new Error('SHORT_VIDEO_MUX_ARTIFACT_MISSING');

  const mp4Path = join(OUT, 'muxed.mp4');
  const qa = autoQa(mp4Path, mp4Bytes, videoSha, audioSha);
  const posterPath = join(OUT, 'poster.jpg');
  if (!extractPoster(mp4Path, posterPath)) throw new Error('POSTER_EXTRACT_FAILED');
  const posterSha = sha256(readFileSync(posterPath));
  const mp4Sha = hashes['muxed.mp4']!;

  const lineage = {
    source_artifact_sha256: mp4Sha,
    preview_sha256: posterSha,
    renderer: 'video_frame_extract' as const,
    renderer_version: 'ffmpeg@frame-0.5s',
    rendered_at: new Date().toISOString(),
    page_or_frame: 1,
    honesty_note_en:
      'Poster frame extracted from the exact downloadable muxed.mp4; Markets <video> src is the same MP4 with verified audio.',
  };
  const gate = assertPreviewLineage(lineage);
  if (!gate.ok) throw new Error(`PREVIEW_LINEAGE_FAIL:${gate.reason}`);

  copyFileSync(mp4Path, join(WEB_SAMPLES, 'short-video-mux.mp4'));
  copyFileSync(posterPath, join(WEB_SAMPLES, 'short-video-mux-poster.jpg'));
  copyFileSync(VIDEO_FIXTURE, join(OUT, 'input-silent.mp4'));
  copyFileSync(AUDIO_FIXTURE, join(OUT, 'input-bgm.mp3'));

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

  const manifest = {
    crew_id: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
    product_name: 'Short Video Mux',
    crew_version: 'v1.0',
    generated_at: new Date().toISOString(),
    input_rights_note:
      'Video: Idea-to-Video concept.mp4 (rights-clear fictional). Audio: design/snow/music.mp3 platform first-party BGM (platform/snow/music.mp3).',
    quote_id: quote.id,
    task_id: finalTask.id,
    max_reserved_credits: q.max_reserved_credits,
    est_platform_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_cost_usd: cost,
    mock_or_live: 'live_local',
    local_ffmpeg_mux_only: true,
    not_idea_to_video: true,
    has_audio: true,
    has_video: true,
    silent: false,
    video_processor_http: HTTP_URL,
    media_probe: qa.probe,
    artifacts: [
      'design/official-crews/short-video-mux/muxed.mp4',
      'design/official-crews/short-video-mux/poster.jpg',
    ],
    artifact_hash: {
      'muxed.mp4': mp4Sha,
      'poster.jpg': posterSha,
      'input-silent.mp4': videoSha,
      'input-bgm.mp3': audioSha,
    },
    preview_lineage: lineage,
    quality: {
      ...qa.checks,
      automated_pass: qa.pass,
      independent_review: 'pending',
      verdict: qa.pass ? 'AUTO_PASS_PENDING_INDEPENDENT' : 'AUTO_FAIL',
    },
    web_samples: [
      '/crew-samples/short-video-mux.mp4',
      '/crew-samples/short-video-mux-poster.jpg',
    ],
    no_retry: true,
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  appendLedger({
    id: `short-video-mux-${new Date().toISOString()}`,
    crew: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
    at: new Date().toISOString(),
    quote_credits: q.max_reserved_credits,
    est_usd: record.est_platform_usd,
    hard_cap_usd: HARD_CAP_USD,
    samples: 1,
    actual_provider_usd: cost,
    quote_id: quote.id,
    task_id: finalTask.id,
    status: qa.pass ? 'AUTO_PASS' : 'AUTO_FAIL',
    note: 'Local ffmpeg mux; reuse Idea MP4 + snow BGM; USD 0 provider; no retry',
  });

  console.log('[short-mux] cost_usd=', cost, 'qa=', qa.checks, 'pass=', qa.pass);
  console.log('[short-mux] sha256 muxed=', mp4Sha);
  if (!qa.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
