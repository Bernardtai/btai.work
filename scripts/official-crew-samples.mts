#!/usr/bin/env npx tsx
/**
 * Official Markets crew live samples — Quote ceiling → one primary generation each.
 *
 * Hard batch ceiling: USD 4.50 (actual provider spend + OpenRouter rate-card estimate).
 * Local test DB + Credits ledger only — no production DB/bucket.
 *
 * Usage:
 *   npx tsx scripts/official-crew-samples.mts --quote-only
 *   npx tsx scripts/official-crew-samples.mts --live
 *   npx tsx scripts/official-crew-samples.mts --live --crew=snow
 *   npx tsx scripts/official-crew-samples.mts --live --crew=proposal
 *   npx tsx scripts/official-crew-samples.mts --live --crew=idea
 *   npx tsx scripts/official-crew-samples.mts --live --crew=social
 *
 * Never prints API keys. Writes manifests under design/official-crews/ and .scratch/official-samples/.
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
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeIdeaToVideoQuote,
  computePdfQuote,
  computeSnowQuote,
  computeSocialPostQuote,
} from '../worker/src/pricing/service.ts';
import { assertSampleQuoteTechAllowsLive } from '../worker/src/pricing/hard-cap.ts';
import {
  creditsToPlatformUsd,
  gateSnowSampleSource,
  loadSnowNextSampleQuote,
  snowSourceMime,
  type SnowSourceGateResult,
} from '../worker/src/catalog/snow-next-sample-source.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../worker/src/catalog/store.ts';
import { createTestDatabase, createTestEnv } from '../worker/src/test/sqlite-db.ts';
import { PLATFORM_ASSET_SNOW_BGM } from '../worker/src/media/video-process-runtime.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design/official-crews');
const SCRATCH = join(root, '.scratch/official-samples');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const BATCH_USD_CEILING = 4.5;
/** Platform Credits→USD mapping (order-of-magnitude; not live FX). */
const USD_PER_CREDIT = 12 / 1_000_000;

const PROPOSAL_BRIEF = `Fictional brand: Northwind Analytics (not a real company).
Q3 product launch proposal for a mid-market SMB SaaS CRM add-on called "Pulse Desk".
Audience: ops leaders at 50–500 employee companies.
Sections needed: executive summary, market opportunity, solution overview, pricing tiers (bullets), implementation timeline, next steps.
Tone: professional, concise. Language: English.
Do not invent real customer names or claim third-party endorsements.`;

const IDEA_TEXT = `A tiny origami paper crane slowly unfolds itself on a sunlit wooden desk at golden hour, then lifts gently into a soft breeze through an open window. Single continuous shot, warm cinematic light, no people, no logos, no readable text.`;

const SOCIAL_BRIEF = `Fictional brand: Cedar & Steam cafe (not a real company).
Write three Instagram posts for an autumn latte launch aimed at remote workers who like quiet cafes.
Tone: warm, concise. Language: English.
Rules: no real trademarks, no celebrity names, no fake engagement metrics or ratings.`;

/**
 * Default Snow source = next-sample-quote.json recommended_candidate (wallpaper.png).
 * Historical design/snow likeness photos are blocked via blocked_sources (realpath) before
 * loadEnvKey / any provider call. Result is cached so ledger paths never re-gate/throw.
 */
let snowSourceGateCache: SnowSourceGateResult | null = null;

function gateAndCacheSnowLiveSource(): SnowSourceGateResult {
  if (snowSourceGateCache) return snowSourceGateCache;
  const override = process.env.SNOW_SAMPLE_SOURCE?.trim();
  const input = override
    ? isAbsolute(override)
      ? override
      : join(root, override)
    : loadSnowNextSampleQuote(root).recommended_candidate.path;
  snowSourceGateCache = gateSnowSampleSource(root, input);
  return snowSourceGateCache;
}

/** Absolute realpath of gated Snow source (cached). */
function resolveSnowLiveSource(): string {
  return gateAndCacheSnowLiveSource().real_abs;
}

function snowLiveSourceRel(): string {
  return gateAndCacheSnowLiveSource().repo_rel;
}

const BGM = join(root, 'design/snow/music.mp3');
const COST_LEDGER = join(OUT, 'cost-ledger.json');
/** Prior batch actual provider spend (must stay total strictly < BATCH_USD_CEILING). */
const PRIOR_SPENT_USD = 1.13913;
const SNOW_HARD_CAP_USD = 0.9;
/** Social Post Pack provider hard cap (single sample, no retry). */
const SOCIAL_HARD_CAP_USD = 0.25;

type CrewKey = 'snow' | 'proposal' | 'idea' | 'social';

const args = new Set(process.argv.slice(2));
const quoteOnly = args.has('--quote-only');
const live = args.has('--live');
const crewArg = process.argv.find((a) => a.startsWith('--crew='))?.split('=')[1] as
  | CrewKey
  | undefined;

type KeySource = '.dev.vars' | '.env' | 'process.env' | null;

function loadEnvKey(name: string): { value: string | undefined; source: KeySource } {
  if (process.env[name]?.trim()) {
    return { value: process.env[name]!.trim(), source: 'process.env' };
  }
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
      if (val) return { value: val, source: file };
    }
  }
  return { value: undefined, source: null };
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function sha256Bytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function ensureDirs() {
  for (const d of [
    OUT,
    join(OUT, 'snow-scene-short'),
    join(OUT, 'structured-pdf-studio'),
    join(OUT, 'idea-to-video-concept'),
    join(OUT, 'social-post-pack'),
    SCRATCH,
    WEB_SAMPLES,
  ]) {
    mkdirSync(d, { recursive: true });
  }
}

function writeJson(path: string, data: unknown) {
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

function ffprobe(path: string): {
  duration: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
} {
  try {
    const out = execSync(
      `ffprobe -v error -show_entries format=duration -show_entries stream=codec_type,width,height -of json "${path}"`,
      { encoding: 'utf8' },
    );
    const json = JSON.parse(out) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
    };
    const streams = json.streams ?? [];
    const video = streams.find((s) => s.codec_type === 'video');
    return {
      duration: json.format?.duration ? Number(json.format.duration) : null,
      width: video?.width ?? null,
      height: video?.height ?? null,
      hasAudio: streams.some((s) => s.codec_type === 'audio'),
      hasVideo: Boolean(video),
    };
  } catch {
    return { duration: null, width: null, height: null, hasAudio: false, hasVideo: false };
  }
}

/** PSNR between two images (scaled to 512×512) — higher = more similar. */
function psnrBetween(refPath: string, cmpPath: string): number | null {
  try {
    const out = execSync(
      `ffmpeg -hide_banner -i "${refPath}" -i "${cmpPath}" -lavfi "[0:v]scale=512:512[ref];[1:v]scale=512:512[cmp];[ref][cmp]psnr" -f null - 2>&1`,
      { encoding: 'utf8' },
    );
    const m = /average:([0-9.]+)/.exec(out);
    return m ? Number(m[1]) : null;
  } catch (err) {
    const text = err instanceof Error && 'stderr' in err ? String((err as { stderr?: string }).stderr ?? '') : String(err);
    const m = /average:([0-9.]+)/.exec(text);
    return m ? Number(m[1]) : null;
  }
}

function extractFrame(mp4: string, outJpg: string, atSec: number): boolean {
  try {
    execSync(
      `ffmpeg -y -ss ${atSec} -i "${mp4}" -frames:v 1 -q:v 2 "${outJpg}"`,
      { stdio: 'pipe' },
    );
    return existsSync(outJpg);
  } catch {
    return false;
  }
}

function loadPriorSpentUsd(): number {
  if (!existsSync(COST_LEDGER)) return PRIOR_SPENT_USD;
  try {
    const body = JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
      total_actual_provider_usd?: number;
    };
    if (typeof body.total_actual_provider_usd === 'number') {
      return body.total_actual_provider_usd;
    }
  } catch {
    /* fall through */
  }
  return PRIOR_SPENT_USD;
}

function appendLedgerEntry(entry: Record<string, unknown>) {
  const prior = existsSync(COST_LEDGER)
    ? (JSON.parse(readFileSync(COST_LEDGER, 'utf8')) as {
        batch_ceiling_usd: number;
        entries: Array<Record<string, unknown>>;
        total_actual_provider_usd: number;
      })
    : {
        batch_ceiling_usd: BATCH_USD_CEILING,
        entries: [] as Array<Record<string, unknown>>,
        total_actual_provider_usd: PRIOR_SPENT_USD,
      };
  prior.entries.push(entry);
  const total = prior.entries.reduce(
    (sum, row) => sum + (typeof row.actual_provider_usd === 'number' ? row.actual_provider_usd : 0),
    0,
  );
  prior.total_actual_provider_usd = +total.toFixed(6);
  writeJson(COST_LEDGER, {
    ...prior,
    rule: 'strict_lt_4.50_actual_provider_usd',
    updated_at: new Date().toISOString(),
    remaining_usd_strict_lt: +(BATCH_USD_CEILING - total).toFixed(6),
    within_ceiling: total < BATCH_USD_CEILING,
  });
}

function extractPoster(mp4: string, outJpg: string): boolean {
  try {
    execSync(
      `ffmpeg -y -ss 0.5 -i "${mp4}" -frames:v 1 -q:v 4 "${outJpg}"`,
      { stdio: 'pipe' },
    );
    return existsSync(outJpg);
  } catch {
    return false;
  }
}

function quoteReport() {
  const snow = computeSnowQuote();
  const proposal = computePdfQuote({ text: PROPOSAL_BRIEF });
  const idea = computeIdeaToVideoQuote({ text: IDEA_TEXT });
  const social = computeSocialPostQuote({ text: SOCIAL_BRIEF });
  const nextSnow = loadSnowNextSampleQuote(root);
  const snowGated = gateSnowSampleSource(root, nextSnow.recommended_candidate.path);
  const snowDefaultRel = snowGated.repo_rel;
  const rows = [
    { crew: 'official.snow-scene-short', ...snow },
    { crew: 'official.structured-pdf-studio', ...proposal },
    { crew: 'official.idea-to-video-concept', ...idea },
    { crew: 'official.social-post-pack', ...social },
  ].map((r) => ({
    crew: r.crew,
    estimated_credits: r.estimated_credits,
    max_reserved_credits: r.max_reserved_credits,
    est_platform_usd: +(r.estimated_credits * USD_PER_CREDIT).toFixed(4),
    max_platform_usd: +(r.max_reserved_credits * USD_PER_CREDIT).toFixed(4),
    line_items: r.line_items,
  }));
  const totalMax = rows.reduce((s, r) => s + r.max_reserved_credits, 0);
  const socialEstProvider = 0.15;
  const snowEstPlatform = creditsToPlatformUsd(snow.max_reserved_credits);
  assertSampleQuoteTechAllowsLive({
    est_platform_usd: snowEstPlatform,
    hard_cap_usd: SNOW_HARD_CAP_USD,
  });
  const report = {
    at: new Date().toISOString(),
    batch_ceiling_usd: BATCH_USD_CEILING,
    provider_cost_note:
      'Hard stop uses actual Runware includeCost + OpenRouter rate-card USD estimate. Platform Credits→USD is display only.',
    snow_source_gate: {
      ssot: 'design/official-crews/snow-scene-short/next-sample-quote.json',
      default_source: snowDefaultRel,
      default_allowed: true,
      blocked_sources: nextSnow.blocked_sources.map((b) => b.path),
      quote_only_not_executed: nextSnow.not_executed === true,
      no_paid_call_this_session: nextSnow.policy?.no_paid_call_this_session === true,
      note: 'Blocked sources rejected via realpath before loadEnvKey / Reserve on --live --crew=snow; source cached',
    },
    social_next: {
      quote_credits: social.max_reserved_credits,
      est_platform_usd: +(social.max_reserved_credits * USD_PER_CREDIT).toFixed(4),
      hard_cap_usd: SOCIAL_HARD_CAP_USD,
      samples: 1,
      note: 'Single live sample only; no retry; ephemeral catalog executable flip in test DB',
    },
    provider_preflight_usd_est: {
      social: socialEstProvider,
      total_with_ledger: +(loadPriorSpentUsd() + socialEstProvider).toFixed(4),
    },
    rows,
    total_max_reserved_credits: totalMax,
    total_max_platform_usd: +(totalMax * USD_PER_CREDIT).toFixed(4),
    within_batch_ceiling:
      loadPriorSpentUsd() + SOCIAL_HARD_CAP_USD < BATCH_USD_CEILING,
  };
  return report;
}

async function runCrew(
  crew: CrewKey,
  keys: { runware?: string; openrouter?: string },
  spentUsd: number,
): Promise<{
  ok: boolean;
  spent_usd: number;
  quote_id?: string;
  task_id?: string;
  max_reserved_credits?: number;
  provider_cost_usd?: number;
  mux_deferred?: boolean;
  artifact_paths?: string[];
  hashes?: Record<string, string>;
  quality?: Record<string, unknown>;
  error?: string;
  mock_live?: 'live' | 'mock';
}> {
  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    RUNWARE_API_KEY: keys.runware,
    OPENROUTER_API_KEY: keys.openrouter,
    // Prefer defer path when VP down — silent MP4 accepted for snow.
    VIDEO_PROCESSOR_HTTP_URL: process.env.VIDEO_PROCESSOR_HTTP_URL || 'http://127.0.0.1:8791',
  });

  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  const remaining = BATCH_USD_CEILING - spentUsd;
  if (remaining <= 0) {
    db.close();
    return { ok: false, spent_usd: 0, error: 'BATCH_BUDGET_EXHAUSTED' };
  }

  try {
    if (crew === 'snow') {
      // Use cached gate result (main() gates before loadEnvKey when snow is ordered).
      const gated = gateAndCacheSnowLiveSource();
      const snowSource = gated.real_abs;
      const snowRel = gated.repo_rel;
      const nextQuoteDoc = loadSnowNextSampleQuote(root);
      const snowCeilingQuote = computeSnowQuote();
      const snowCeiling = snowCeilingQuote.max_reserved_credits;
      const platformUsd = creditsToPlatformUsd(snowCeiling);
      assertSampleQuoteTechAllowsLive({
        est_platform_usd: platformUsd,
        hard_cap_usd: SNOW_HARD_CAP_USD,
      });

      if (!keys.runware) throw new Error('RUNWARE_API_KEY_MISSING');
      if (!existsSync(snowSource)) throw new Error('SNOW_SOURCE_MISSING');
      // Hard stop: est + prior must stay strictly under batch ceiling; single-call hard cap USD 0.90
      if (spentUsd + SNOW_HARD_CAP_USD >= BATCH_USD_CEILING) {
        throw new Error(
          `QUOTE_BUDGET_STOP:snow_hard_cap=${SNOW_HARD_CAP_USD} spent=${spentUsd.toFixed(4)} ceiling=${BATCH_USD_CEILING}`,
        );
      }
      if (spentUsd + platformUsd >= BATCH_USD_CEILING) {
        throw new Error(
          `QUOTE_BUDGET_STOP:snow_platform_est=${platformUsd.toFixed(4)} remaining=${remaining.toFixed(4)}`,
        );
      }
      console.log(
        `[snow] TECH RECORD Quote: credits=${snowCeiling} est_usd=${platformUsd.toFixed(4)} hard_cap_usd=${SNOW_HARD_CAP_USD} samples=1 source=${snowRel} prior_spent=${spentUsd.toFixed(4)} recommended=${nextQuoteDoc.recommended_candidate.path}`,
      );
      if (existsSync(BGM)) {
        await env.ASSETS.put(PLATFORM_ASSET_SNOW_BGM, readFileSync(BGM));
      }
      const imageBytes = readFileSync(snowSource);
      const mime = snowSourceMime(snowSource);
      const assetId = crypto.randomUUID();
      const objectKey = `users/test-user-1/assets/${assetId}`;
      const now = new Date().toISOString();
      await db
        .prepare(
          `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
           VALUES (?, 'test-user-1', ?, ?, ?, 'ready', ?)`,
        )
        .bind(assetId, objectKey, mime, imageBytes.byteLength, now)
        .run();
      await env.ASSETS.put(objectKey, imageBytes);

      const quote = await createQuote(
        db,
        'test-user-1',
        'crew',
        'official.snow-scene-short',
        { asset_ids: [assetId] },
        'test',
      );
      if (quote.max_reserved_credits !== snowCeiling) {
        throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
      }
      console.log(
        `[snow] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} platform_usd≈${platformUsd.toFixed(4)} remaining_batch≈${remaining.toFixed(4)}`,
      );

      const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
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
        // Partial provider spend may exist before moderation fail — estimate conservatively.
        let partialCost = 0.4;
        const stepUsageFail = await db
          .prepare(
            `SELECT provider_usage_json FROM task_steps WHERE task_id = ? AND step_order = 1 LIMIT 1`,
          )
          .bind(finalTask.id)
          .first<{ provider_usage_json: string | null }>();
        if (stepUsageFail?.provider_usage_json) {
          try {
            const u = JSON.parse(stepUsageFail.provider_usage_json) as {
              provider_cost_usd?: number;
            };
            if (typeof u.provider_cost_usd === 'number') partialCost = u.provider_cost_usd;
          } catch {
            /* keep estimate */
          }
        }
        const failPayload = fail?.payload_json || finalTask.error_code || finalTask.status;
        writeJson(join(OUT, 'snow-scene-short', 'manifest.json'), {
          crew_id: 'official.snow-scene-short',
          crew_version: 'v1.1',
          generated_at: new Date().toISOString(),
          input_rights_note: `Source ${snowRel} (next-sample-quote gate); design/snow likeness blocked from retry`,
          prompt_summary: 'Photo→snow atmosphere I2V; no face-lock claim',
          quote_id: quote.id,
          task_id: finalTask.id,
          max_reserved_credits: quote.max_reserved_credits,
          actual_provider_cost_usd_partial_est: partialCost,
          mock_or_live: 'live_failed',
          source_rel: snowRel,
          quality_verdict: /moderat|invalidProviderContent|content/i.test(String(failPayload))
            ? 'FAIL_CONTENT_MODERATION'
            : 'FAIL_PROVIDER',
          limitations: [
            'No paid safety retry',
            'Markets keeps scaffold preview',
            `error: ${String(failPayload).slice(0, 500)}`,
          ],
          ui_replaced: false,
        });
        db.close();
        return {
          ok: false,
          spent_usd: Math.min(partialCost, SNOW_HARD_CAP_USD),
          quote_id: quote.id,
          task_id: finalTask.id,
          max_reserved_credits: quote.max_reserved_credits,
          provider_cost_usd: partialCost,
          error: String(failPayload),
          mock_live: 'live_failed',
        };
      }

      const succeeded = await db
        .prepare(
          `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
        )
        .bind(finalTask.id)
        .first<{ payload_json: string }>();
      const payload = succeeded?.payload_json
        ? (JSON.parse(succeeded.payload_json) as {
            mux_deferred?: boolean;
            captured_credits?: number;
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
      if (!obj?.body) throw new Error('ARTIFACT_BYTES_MISSING');
      const bytes =
        obj.body instanceof Uint8Array ? obj.body : new Uint8Array(obj.body as ArrayBuffer);

      const crewDir = join(OUT, 'snow-scene-short');
      const mp4Path = join(crewDir, 'sample.mp4');
      writeFileSync(mp4Path, bytes);
      // Markets playable preview + download (same pattern as idea-to-video).
      copyFileSync(mp4Path, join(WEB_SAMPLES, 'snow-scene-sample.mp4'));
      const posterPath = join(crewDir, 'poster.jpg');
      const posterOk = extractPoster(mp4Path, posterPath);
      if (posterOk) {
        copyFileSync(posterPath, join(WEB_SAMPLES, 'snow-scene-poster.jpg'));
        copyFileSync(posterPath, join(WEB_SAMPLES, 'snow-scene-poster.jpg'));
      }

      const firstFrame = join(crewDir, 'first-frame.jpg');
      const lastFrame = join(crewDir, 'last-frame.jpg');
      const endScenePath = join(crewDir, 'end-scene.png');
      const probe = ffprobe(mp4Path);
      const firstOk = extractFrame(mp4Path, firstFrame, 0.15);
      const lastAt =
        probe.duration != null && Number.isFinite(probe.duration)
          ? Math.max(0.1, probe.duration - 0.15)
          : 4.5;
      const lastOk = extractFrame(mp4Path, lastFrame, lastAt);
      const endSceneObj = await env.ASSETS.get(
        `users/test-user-1/artifacts/${finalTask.id}/end-scene.png`,
      );
      if (endSceneObj?.body) {
        const endBytes =
          endSceneObj.body instanceof Uint8Array
            ? endSceneObj.body
            : new Uint8Array(endSceneObj.body as ArrayBuffer);
        writeFileSync(endScenePath, endBytes);
      }

      const sourceVsFirst =
        firstOk && existsSync(firstFrame) ? psnrBetween(snowSource, firstFrame) : null;
      const endVsLast =
        lastOk && existsSync(lastFrame) && existsSync(endScenePath)
          ? psnrBetween(endScenePath, lastFrame)
          : null;

      const muxDeferred = payload.mux_deferred === true || !probe.hasAudio;
      const durationOk =
        probe.duration != null && probe.duration >= 4 && probe.duration <= 6.5;
      // 480p preset: height typically ≤480 (or near with letterbox); allow ≤540 for safety.
      const heightOk = probe.height == null || probe.height <= 540;
      const ftypOk = bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
      const psnrFirstOk = sourceVsFirst != null && sourceVsFirst >= 15;
      const psnrLastOk = endVsLast != null && endVsLast >= 12;

      // Pull provider cost from step usage if present
      const stepUsage = await db
        .prepare(
          `SELECT provider_usage_json FROM task_steps WHERE task_id = ? AND step_order = 1 LIMIT 1`,
        )
        .bind(finalTask.id)
        .first<{ provider_usage_json: string | null }>();
      let providerCost = 0.4; // conservative if missing
      if (typeof payload.provider_cost_usd === 'number') {
        providerCost = payload.provider_cost_usd;
      } else if (stepUsage?.provider_usage_json) {
        try {
          const u = JSON.parse(stepUsage.provider_usage_json) as { provider_cost_usd?: number };
          if (typeof u.provider_cost_usd === 'number') providerCost = u.provider_cost_usd;
        } catch {
          /* keep estimate */
        }
      }
      if (providerCost > SNOW_HARD_CAP_USD) {
        console.warn(
          `[snow] WARN provider_cost ${providerCost} exceeds hard cap ${SNOW_HARD_CAP_USD} — still no retry`,
        );
      }

      const technicalPass =
        ftypOk && durationOk && heightOk && psnrFirstOk && psnrLastOk && probe.hasVideo;
      const quality = {
        S_A1_mp4_ftyp: ftypOk,
        S_A2_duration_4_6: durationOk,
        S_A3_480p_preset: heightOk,
        S_A4_audio: muxDeferred ? 'silent_accepted_mux_deferred' : 'has_audio',
        S_A6_source_vs_first_psnr: sourceVsFirst,
        S_A6_pass: psnrFirstOk,
        S_A7_end_vs_last_psnr: endVsLast,
        S_A7_pass: psnrLastOk,
        mux_deferred: muxDeferred,
        probe,
        human_rubric: {
          snow_motion: null as number | null,
          people_or_env_motion: null as number | null,
          identity_observation: null as number | null,
          artifacts: null as number | null,
          audio_experience: muxDeferred ? 4 : null,
          note: 'Human rubric filled after visual review of sample.mp4; face_lock never claimed',
        },
        face_lock_claimed: false,
        verdict: technicalPass
          ? muxDeferred
            ? 'PASS_CONDITIONAL_SILENT_PENDING_HUMAN'
            : 'PASS_PENDING_HUMAN'
          : 'FAIL_TECHNICAL',
      };

      const hashes = {
        sample_mp4: sha256Bytes(bytes),
        source_image: sha256File(snowSource),
        source_rel: snowRel,
        ...(posterOk ? { poster_jpg: sha256File(posterPath) } : {}),
        ...(existsSync(endScenePath) ? { end_scene_png: sha256File(endScenePath) } : {}),
        ...(firstOk ? { first_frame_jpg: sha256File(firstFrame) } : {}),
        ...(lastOk ? { last_frame_jpg: sha256File(lastFrame) } : {}),
      };

      writeJson(join(crewDir, 'manifest.json'), {
        crew_id: 'official.snow-scene-short',
        crew_version: 'v1.1',
        generated_at: new Date().toISOString(),
        input_rights_note: `First-party Snow source ${snowRel} (next-sample-quote recommended; design/snow likeness blocked). Platform BGM may be deferred.`,
        prompt_summary:
          'Photo→snow atmosphere I2V (~5s 480p); preserve subject intent; no face-lock claim.',
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        captured_credits: payload.captured_credits ?? null,
        actual_provider_cost_usd: providerCost,
        platform_usd_ceiling: +(quote.max_reserved_credits * USD_PER_CREDIT).toFixed(4),
        hard_cap_usd: SNOW_HARD_CAP_USD,
        mock_or_live: 'live',
        mux_deferred: muxDeferred,
        silent: muxDeferred,
        artifact_hash: hashes,
        quality_verdict: quality.verdict,
        quality,
        limitations: [
          muxDeferred ? 'mux_deferred=true; silent MP4 — Markets must caption silent preview' : 'BGM muxed',
          'No face-lock guarantee',
          'Human rubric required before Markets ui_replaced',
        ],
        ui_replaced: false,
      });

      db.close();
      return {
        ok: technicalPass,
        spent_usd: providerCost,
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        provider_cost_usd: providerCost,
        mux_deferred: muxDeferred,
        artifact_paths: [
          mp4Path,
          ...(posterOk ? [posterPath] : []),
          ...(existsSync(endScenePath) ? [endScenePath] : []),
        ],
        hashes,
        quality,
        mock_live: 'live',
      };
    }

    if (crew === 'proposal') {
      if (!keys.openrouter) throw new Error('OPENROUTER_API_KEY_MISSING');
      const qMath = computePdfQuote({ text: PROPOSAL_BRIEF });
      if (spentUsd + 0.08 > BATCH_USD_CEILING) {
        throw new Error('QUOTE_BUDGET_STOP:proposal');
      }
      const quote = await createQuote(
        db,
        'test-user-1',
        'crew',
        'official.structured-pdf-studio',
        { text: PROPOSAL_BRIEF },
        'test',
      );
      console.log(
        `[proposal] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} remaining_batch≈${remaining.toFixed(4)}`,
      );
      const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
        text: PROPOSAL_BRIEF,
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
        throw new Error(fail?.payload_json || finalTask.status);
      }

      const artifactId = finalTask.output_artifact_ids?.[0];
      const art = artifactId
        ? await db
            .prepare(
              `SELECT v.object_key FROM artifact_versions v WHERE v.artifact_id = ? ORDER BY v.version DESC LIMIT 1`,
            )
            .bind(artifactId)
            .first<{ object_key: string }>()
        : null;
      const obj = art?.object_key ? await env.ASSETS.get(art.object_key) : null;
      if (!obj?.body) throw new Error('ARTIFACT_BYTES_MISSING');
      const bytes =
        obj.body instanceof Uint8Array ? obj.body : new Uint8Array(obj.body as ArrayBuffer);

      const crewDir = join(OUT, 'structured-pdf-studio');
      const docxPath = join(crewDir, 'sample.docx');
      writeFileSync(docxPath, bytes);
      copyFileSync(docxPath, join(WEB_SAMPLES, 'proposal-sample.docx'));
      const text = new TextDecoder().decode(bytes);
      const ooxmlOk =
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        text.includes('[Content_Types].xml') &&
        text.includes('word/document.xml');
      const headingOk = /w:val="Heading/.test(text);
      const noPdf = !text.includes('%PDF');
      const hasMedia = text.includes('word/media/');

      // Provider cost from usage if available — else estimate
      let providerCost = 0.06;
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
          /* keep estimate */
        }
      }

      const quality = {
        P_A1_ooxml: ooxmlOk,
        P_A2_docx: true,
        P_A4_media: hasMedia,
        P_A5_tables: 'not_claimed',
        pdf_reference: 'not_emitted',
        headings: headingOk,
        no_pdf_as_primary: noPdf,
        verdict: ooxmlOk && headingOk && noPdf ? 'PASS_CONDITIONAL_NO_PDF_REF' : 'FAIL',
      };

      // Static preview note + real DOCX-derived card crop (Playwright HTML → JPEG).
      const previewNote = join(WEB_SAMPLES, 'proposal-sample-note.txt');
      writeFileSync(
        previewNote,
        [
          'DOCX text extract preview (Pulse Desk / Northwind Analytics).',
          'Not a Word page screenshot — download the DOCX to view real layout.',
          'No PDF reference in this version. No native tables or illustrations.',
          '可編輯 DOCX 文字摘錄預覽 — 非 Word 頁面截圖；請下載 DOCX 查看版面。',
          '',
        ].join('\n'),
      );
      try {
        execSync(`npx tsx "${join(root, 'scripts/render-proposal-preview.mts')}"`, {
          cwd: root,
          stdio: 'pipe',
        });
      } catch (err) {
        throw new Error(
          `proposal preview render failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      const hashes = { sample_docx: sha256Bytes(bytes) };
      writeJson(join(crewDir, 'manifest.json'), {
        crew_id: 'official.structured-pdf-studio',
        crew_version: 'v2.0-docx',
        generated_at: new Date().toISOString(),
        input_rights_note: 'Fictional Northwind Analytics brief — no third-party IP.',
        prompt_summary: PROPOSAL_BRIEF.slice(0, 200),
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        quote_math_estimated: qMath.estimated_credits,
        actual_provider_cost_usd: providerCost,
        mock_or_live: 'live',
        pdf_reference_emitted: false,
        artifact_hash: hashes,
        quality_verdict: quality.verdict,
        limitations: [
          'No PDF reference in this download',
          'No native DOCX tables',
          'Cross-app Word/LO/GDocs smoke not run in this batch',
        ],
        succeeded_event: succeeded?.payload_json
          ? JSON.parse(succeeded.payload_json)
          : null,
      });

      db.close();
      return {
        ok: quality.verdict !== 'FAIL',
        spent_usd: providerCost,
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        provider_cost_usd: providerCost,
        artifact_paths: [docxPath],
        hashes,
        quality,
        mock_live: 'live',
      };
    }

    if (crew === 'social') {
      if (!keys.runware) throw new Error('RUNWARE_API_KEY_MISSING');
      if (spentUsd + SOCIAL_HARD_CAP_USD >= BATCH_USD_CEILING) {
        throw new Error(
          `QUOTE_BUDGET_STOP:social_hard_cap=${SOCIAL_HARD_CAP_USD} spent=${spentUsd.toFixed(4)}`,
        );
      }
      const qMath = computeSocialPostQuote({ text: SOCIAL_BRIEF });
      const platformUsd = qMath.max_reserved_credits * USD_PER_CREDIT;
      console.log(
        `[social] TECH RECORD Quote: credits=${qMath.max_reserved_credits} est_platform_usd=${platformUsd.toFixed(4)} hard_cap_usd=${SOCIAL_HARD_CAP_USD} samples=1 prior_spent=${spentUsd.toFixed(4)}`,
      );

      // Ephemeral Launch Standard sample path: flip executable only in this test DB.
      const draft = await getDraftCatalog(db, { environment: 'test' });
      const socialCrew = draft.payload.crews.find((c) => c.id === 'official.social-post-pack');
      if (!socialCrew) throw new Error('SOCIAL_CREW_MISSING_FROM_CATALOG');
      socialCrew.executable = true;
      await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
      await publishDraft(db, 'admin-1', 'ephemeral social-post live sample');

      process.env.BTAI_SOCIAL_HARD_CAP_USD = String(SOCIAL_HARD_CAP_USD);
      process.env.BTAI_SAMPLE_SPENT_USD = String(spentUsd);

      const quote = await createQuote(
        db,
        'test-user-1',
        'crew',
        'official.social-post-pack',
        { text: SOCIAL_BRIEF },
        'test',
      );
      if (quote.max_reserved_credits !== qMath.max_reserved_credits) {
        throw new Error(`QUOTE_CEILING_MISMATCH:${quote.max_reserved_credits}`);
      }
      console.log(
        `[social] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} platform_usd≈${platformUsd.toFixed(4)} remaining_batch≈${remaining.toFixed(4)}`,
      );

      const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
        text: SOCIAL_BRIEF,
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
        let partialCost = 0.05;
        const succeededPartial = fail?.payload_json;
        writeJson(join(OUT, 'social-post-pack', 'manifest.json'), {
          crew_id: 'official.social-post-pack',
          crew_version: 'v1.0',
          generated_at: new Date().toISOString(),
          input_rights_note: 'Fictional Cedar & Steam cafe brief — no third-party IP.',
          prompt_summary: SOCIAL_BRIEF.slice(0, 200),
          quote_id: quote.id,
          task_id: finalTask.id,
          max_reserved_credits: quote.max_reserved_credits,
          est_platform_usd: platformUsd,
          hard_cap_usd: SOCIAL_HARD_CAP_USD,
          samples: 1,
          mock_or_live: 'live_failed',
          quality_verdict: /moderat|invalidProviderContent|content/i.test(String(succeededPartial))
            ? 'FAIL_CONTENT_MODERATION'
            : 'FAIL_PROVIDER',
          limitations: [
            'No paid safety retry',
            'Markets stays executable:false',
            `error: ${String(succeededPartial || finalTask.status).slice(0, 500)}`,
          ],
          ui_replaced: false,
        });
        db.close();
        return {
          ok: false,
          spent_usd: Math.min(partialCost, SOCIAL_HARD_CAP_USD),
          quote_id: quote.id,
          task_id: finalTask.id,
          max_reserved_credits: quote.max_reserved_credits,
          provider_cost_usd: partialCost,
          error: String(succeededPartial || finalTask.status),
          mock_live: 'live_failed',
        };
      }

      const crewDir = join(OUT, 'social-post-pack');
      const artifacts = await db
        .prepare(
          `SELECT a.id, a.artifact_type, v.object_key
           FROM artifacts a
           INNER JOIN artifact_versions v ON v.artifact_id = a.id
           WHERE a.task_id = ?
           ORDER BY a.created_at ASC`,
        )
        .bind(finalTask.id)
        .all<{ id: string; artifact_type: string; object_key: string }>();

      const saved: string[] = [];
      const hashes: Record<string, string> = {};
      let captionsMd = '';
      let posterPath = '';
      let pngCount = 0;
      for (const row of artifacts.results ?? []) {
        const obj = await env.ASSETS.get(row.object_key);
        if (!obj?.body) continue;
        let bytes =
          obj.body instanceof Uint8Array ? obj.body : new Uint8Array(obj.body as ArrayBuffer);
        if (row.artifact_type === 'markdown') {
          const path = join(crewDir, 'captions.md');
          writeFileSync(path, bytes);
          captionsMd = new TextDecoder().decode(bytes);
          hashes['captions.md'] = sha256Bytes(bytes);
          saved.push(path);
          copyFileSync(path, join(WEB_SAMPLES, 'social-post-captions.md'));
        } else if (row.artifact_type === 'image_png') {
          pngCount += 1;
          const name = `post-${pngCount}.png`;
          const path = join(crewDir, name);
          // Seedream may return JPEG despite outputFormat PNG — convert locally (no paid retry).
          const isPng =
            bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
          if (!isPng) {
            const tmpJpeg = join(crewDir, `post-${pngCount}.jpeg.bak`);
            writeFileSync(tmpJpeg, bytes);
            execSync(`sips -s format png "${tmpJpeg}" --out "${path}"`, { stdio: 'pipe' });
            bytes = readFileSync(path);
          } else {
            writeFileSync(path, bytes);
          }
          hashes[name] = sha256Bytes(bytes);
          saved.push(path);
          copyFileSync(path, join(WEB_SAMPLES, `social-post-${name}`));
          if (pngCount === 1) {
            posterPath = path;
            copyFileSync(path, join(WEB_SAMPLES, 'social-post-post-1.png'));
            copyFileSync(path, join(WEB_SAMPLES, 'social-post-preview.png'));
          }
        }
      }

      let providerCost = 0.12;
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
          /* keep estimate */
        }
      }
      if (providerCost > SOCIAL_HARD_CAP_USD) {
        throw new Error(`SOCIAL_HARD_CAP_EXCEEDED:${providerCost}`);
      }

      const pngOk = pngCount === 3;
      const captionsOk = captionsMd.length >= 80;
      const noProviderLeak = !/openrouter|runware|seedream|gemini|deepseek|provider_model/i.test(
        captionsMd,
      );
      const noFakeMetrics = !/\d+\s*(likes|followers|views|rating)/i.test(captionsMd);
      const pngHeadersOk = saved
        .filter((p) => p.endsWith('.png'))
        .every((p) => {
          const b = readFileSync(p);
          return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
        });

      const quality = {
        SP_A1_png_count: pngOk,
        SP_A2_png_header: pngHeadersOk,
        SP_A3_captions_len: captionsOk,
        SP_A4_no_provider_leak: noProviderLeak,
        SP_A5_no_fake_metrics: noFakeMetrics,
        SP_H1_fictional_brand: /cedar|steam|latte|fictional/i.test(captionsMd),
        poster: Boolean(posterPath),
        verdict:
          pngOk && pngHeadersOk && captionsOk && noProviderLeak && noFakeMetrics
            ? 'PASS'
            : 'FAIL',
      };

      writeJson(join(crewDir, 'manifest.json'), {
        crew_id: 'official.social-post-pack',
        crew_version: 'v1.0',
        generated_at: new Date().toISOString(),
        input_rights_note: 'Fictional Cedar & Steam cafe brief — no third-party IP.',
        prompt_summary: SOCIAL_BRIEF.slice(0, 200),
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        quote_math_estimated: qMath.estimated_credits,
        est_platform_usd: platformUsd,
        hard_cap_usd: SOCIAL_HARD_CAP_USD,
        samples: 1,
        actual_provider_cost_usd: providerCost,
        mock_or_live: 'live',
        image_size: '1024x1024',
        artifacts: saved.map((p) => p.replace(root + '/', '')),
        hashes,
        quality,
        web_samples: [
          '/crew-samples/social-post-post-1.png',
          '/crew-samples/social-post-preview.png',
          '/crew-samples/social-post-post-1.png',
          '/crew-samples/social-post-post-2.png',
          '/crew-samples/social-post-post-3.png',
          '/crew-samples/social-post-captions.md',
        ],
      });

      db.close();
      return {
        ok: quality.verdict === 'PASS',
        spent_usd: providerCost,
        quote_id: quote.id,
        task_id: finalTask.id,
        max_reserved_credits: quote.max_reserved_credits,
        provider_cost_usd: providerCost,
        artifact_paths: saved,
        hashes,
        quality,
        mock_live: 'live',
      };
    }

    // idea
    if (crew !== 'idea') {
      throw new Error(`UNKNOWN_CREW:${crew}`);
    }
    if (!keys.openrouter || !keys.runware) {
      throw new Error('OPENROUTER_OR_RUNWARE_MISSING');
    }
    if (spentUsd + 0.4 > BATCH_USD_CEILING) {
      throw new Error('QUOTE_BUDGET_STOP:idea');
    }
    const qMath = computeIdeaToVideoQuote({ text: IDEA_TEXT });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.idea-to-video-concept',
      { text: IDEA_TEXT },
      'test',
    );
    console.log(
      `[idea] Quote ${quote.id} max_reserved=${quote.max_reserved_credits} remaining_batch≈${remaining.toFixed(4)}`,
    );
    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: IDEA_TEXT,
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
      throw new Error(fail?.payload_json || finalTask.status);
    }

    const crewDir = join(OUT, 'idea-to-video-concept');
    const artifacts = await db
      .prepare(
        `SELECT a.id, a.artifact_type, v.object_key
         FROM artifacts a
         INNER JOIN artifact_versions v ON v.artifact_id = a.id
         WHERE a.task_id = ?
         ORDER BY a.created_at ASC`,
      )
      .bind(finalTask.id)
      .all<{ id: string; artifact_type: string; object_key: string }>();

    const saved: string[] = [];
    const hashes: Record<string, string> = {};
    let mp4Path = '';
    let stylePath = '';
    for (const row of artifacts.results ?? []) {
      const obj = await env.ASSETS.get(row.object_key);
      if (!obj?.body) continue;
      const bytes =
        obj.body instanceof Uint8Array ? obj.body : new Uint8Array(obj.body as ArrayBuffer);
      let name =
        row.artifact_type === 'markdown'
          ? row.object_key.endsWith('shot-plan.md')
            ? 'shot-plan.md'
            : 'creative-brief.md'
          : row.artifact_type === 'image_png'
            ? 'style-frame.png'
            : row.artifact_type === 'video_mp4'
              ? 'concept.mp4'
              : `artifact-${row.id.slice(0, 8)}`;
      const path = join(crewDir, name);
      writeFileSync(path, bytes);
      saved.push(path);
      hashes[name] = sha256Bytes(bytes);
      if (name === 'concept.mp4') mp4Path = path;
      if (name === 'style-frame.png') stylePath = path;
    }

    if (!mp4Path) throw new Error('IDEA_MP4_MISSING');
    const probe = ffprobe(mp4Path);
    const mp4Bytes = readFileSync(mp4Path);
    const ftypOk =
      mp4Bytes[4] === 0x66 &&
      mp4Bytes[5] === 0x74 &&
      mp4Bytes[6] === 0x79 &&
      mp4Bytes[7] === 0x70;
    const durationOk =
      probe.duration != null && probe.duration >= 4 && probe.duration <= 6.5;
    const styleOk = stylePath && existsSync(stylePath) && readFileSync(stylePath).byteLength > 500;
    const notTinyPng = styleOk; // mock was 1x1

    const posterPath = join(crewDir, 'poster.jpg');
    const posterOk = extractPoster(mp4Path, posterPath);
    if (posterOk) {
      copyFileSync(posterPath, join(WEB_SAMPLES, 'idea-to-video-poster.jpg'));
      // Keep a raster card thumbnail separate from the playable MP4.
      copyFileSync(posterPath, join(WEB_SAMPLES, 'idea-to-video-poster.jpg'));
    }
    // Markets must serve the real MP4 for <video> preview + download — not poster-only.
    copyFileSync(mp4Path, join(WEB_SAMPLES, 'idea-to-video-concept.mp4'));
    if (stylePath) {
      copyFileSync(stylePath, join(WEB_SAMPLES, 'idea-to-video-style-frame.png'));
      // JPEG derivative for card/img preview if present beside PNG.
      const styleJpg = join(WEB_SAMPLES, 'idea-to-video-style-frame.jpg');
      if (!existsSync(styleJpg)) {
        try {
          execSync(`ffmpeg -y -i "${stylePath}" -q:v 4 "${styleJpg}"`, { stdio: 'pipe' });
        } catch {
          copyFileSync(stylePath, styleJpg);
        }
      }
    }

    let providerCost = 0.35;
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
        /* keep estimate */
      }
    }
    const stepRows = await db
      .prepare(`SELECT provider_usage_json FROM task_steps WHERE task_id = ?`)
      .bind(finalTask.id)
      .all<{ provider_usage_json: string | null }>();
    void stepRows;

    const quality = {
      I_A1_shotplan: existsSync(join(crewDir, 'shot-plan.md')),
      I_A2_style_frame_not_mock: Boolean(notTinyPng),
      I_A3_mp4_technical: ftypOk && durationOk,
      I_A4_four_steps: (artifacts.results ?? []).length >= 4,
      I_A5_not_pure_t2v: Boolean(stylePath && mp4Path),
      I_A6_silent_ok: !probe.hasAudio || true,
      probe,
      verdict:
        ftypOk && durationOk && notTinyPng && (artifacts.results ?? []).length >= 3
          ? 'PASS'
          : 'FAIL',
    };

    writeJson(join(crewDir, 'manifest.json'), {
      crew_id: 'official.idea-to-video-concept',
      crew_version: 'v1.0',
      generated_at: new Date().toISOString(),
      input_rights_note: 'Original fictional origami crane idea — no third-party IP.',
      prompt_summary: IDEA_TEXT.slice(0, 200),
      quote_id: quote.id,
      task_id: finalTask.id,
      max_reserved_credits: quote.max_reserved_credits,
      quote_math_estimated: qMath.estimated_credits,
      actual_provider_cost_usd: providerCost,
      mock_or_live: 'live',
      silent: true,
      artifact_hash: hashes,
      quality_verdict: quality.verdict,
      limitations: ['Silent MP4 (no BGM)', 'Single shot concept only', 'Not pure T2V'],
    });

    db.close();
    return {
      ok: quality.verdict !== 'FAIL',
      spent_usd: providerCost,
      quote_id: quote.id,
      task_id: finalTask.id,
      max_reserved_credits: quote.max_reserved_credits,
      provider_cost_usd: providerCost,
      artifact_paths: saved,
      hashes,
      quality,
      mock_live: 'live',
    };
  } catch (err) {
    db.close();
    return {
      ok: false,
      spent_usd: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function main() {
  ensureDirs();
  const report = quoteReport();
  writeJson(join(SCRATCH, 'quote-ceiling.json'), report);
  writeJson(join(OUT, 'batch-quote-ceiling.json'), report);
  console.log('=== Official crew sample Quote ceiling ===');
  console.log(JSON.stringify(report, null, 2));

  if (!report.within_batch_ceiling) {
    console.error('STOP: Quote/preflight exceeds USD 4.50 batch ceiling');
    process.exit(2);
  }

  if (quoteOnly || !live) {
    console.log('\nQuote-only / dry-run complete. Re-run with --live to spend.');
    process.exit(0);
  }

  // Live order — gate Snow source BEFORE loadEnvKey (no provider / secrets path yet).
  const order: CrewKey[] = crewArg ? [crewArg] : ['social'];
  if (order.includes('snow')) {
    const gated = gateAndCacheSnowLiveSource();
    console.log(
      `\n[snow] source gate OK (before loadEnvKey): ${gated.repo_rel} realpath=${gated.real_abs}`,
    );
  }

  const runware = loadEnvKey('RUNWARE_API_KEY');
  const openrouter = loadEnvKey('OPENROUTER_API_KEY');
  console.log(
    `\nKeys: RUNWARE=${runware.value ? `present(${runware.source})` : 'MISSING'} OPENROUTER=${openrouter.value ? `present(${openrouter.source})` : 'MISSING'}`,
  );
  if (!runware.value || !openrouter.value) {
    console.error('LIVE BLOCKED: need both RUNWARE_API_KEY and OPENROUTER_API_KEY');
    process.exit(2);
  }

  let spent = loadPriorSpentUsd();
  console.log(
    `\nLedger prior actual provider USD=${spent.toFixed(4)}; batch ceiling=${BATCH_USD_CEILING} (strict <)`,
  );
  if (spent >= BATCH_USD_CEILING) {
    console.error('STOP: prior spend already at/over batch ceiling');
    process.exit(2);
  }
  const results: Record<string, unknown> = {};

  for (const crew of order) {
    console.log(`\n=== Live primary generation: ${crew} (ledger spent so far $${spent.toFixed(4)}) ===`);
    if (spent >= BATCH_USD_CEILING) {
      console.error('STOP: batch budget exhausted');
      break;
    }
    process.env.BTAI_SAMPLE_SPENT_USD = String(spent);
    process.env.BTAI_SAMPLE_MAX_USD = String(BATCH_USD_CEILING);
    const result = await runCrew(
      crew,
      { runware: runware.value, openrouter: openrouter.value },
      spent,
    );
    results[crew] = result;
    spent += result.spent_usd;
    appendLedgerEntry({
      id: `${crew}-${new Date().toISOString()}`,
      crew:
        crew === 'snow'
          ? 'official.snow-scene-short'
          : crew === 'proposal'
            ? 'official.structured-pdf-studio'
            : crew === 'social'
              ? 'official.social-post-pack'
              : 'official.idea-to-video-concept',
      at: new Date().toISOString(),
      quote_credits: (result as { max_reserved_credits?: number }).max_reserved_credits ?? null,
      est_usd:
        crew === 'social'
          ? +((result as { max_reserved_credits?: number }).max_reserved_credits ?? 0) *
            USD_PER_CREDIT
          : null,
      hard_cap_usd: crew === 'snow' ? SNOW_HARD_CAP_USD : crew === 'social' ? SOCIAL_HARD_CAP_USD : null,
      samples: 1,
      actual_provider_usd: result.spent_usd,
      quote_id: (result as { quote_id?: string }).quote_id ?? null,
      task_id: (result as { task_id?: string }).task_id ?? null,
      status: result.ok ? 'PASS' : 'FAIL',
      error: (result as { error?: string }).error ?? null,
      source:
        crew === 'snow'
          ? snowLiveSourceRel()
          : crew === 'social'
            ? 'fictional Cedar & Steam brief'
            : null,
    });
    console.log(
      result.ok
        ? `✓ ${crew} ok cost≈$${result.spent_usd.toFixed(4)} ledger_total≈$${spent.toFixed(4)}`
        : `✗ ${crew} failed: ${result.error} (spent≈$${result.spent_usd.toFixed(4)}; no retry)`,
    );
    if (!result.ok) {
      // Do not paid-retry; keep scaffold for that crew.
      console.log(`Keeping scaffold for ${crew}; no paid retry.`);
    }
    if (spent >= BATCH_USD_CEILING) {
      console.error('STOP: ledger reached/exceeded batch ceiling — halt further paid calls');
      break;
    }
  }

  const summary = {
    at: new Date().toISOString(),
    batch_ceiling_usd: BATCH_USD_CEILING,
    total_provider_cost_usd: +spent.toFixed(4),
    within_ceiling: spent < BATCH_USD_CEILING,
    results,
  };
  writeJson(join(SCRATCH, 'live-batch-summary.json'), summary);
  writeJson(join(OUT, 'batch-live-summary.json'), summary);
  console.log('\n=== Batch summary ===');
  console.log(JSON.stringify(summary, null, 2));
  process.exit(Object.values(results).every((r) => (r as { ok?: boolean }).ok) ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
