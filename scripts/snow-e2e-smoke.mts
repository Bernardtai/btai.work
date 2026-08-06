#!/usr/bin/env npx tsx
/**
 * Task 11 — Snow sample E2E release gate
 *
 * Proves catalog → quote snapshot → Runware P-full → video_processor mux → artifact.
 * Does NOT invent mock success when RUNWARE_API_KEY is missing.
 *
 * Usage:
 *   npm run snow:e2e:smoke              # prereq check + fail-closed (no AI spend)
 *   npm run snow:e2e:smoke -- --check   # prereqs only
 *   npm run snow:e2e:smoke -- --live    # real Quote→Task (needs key + mux server)
 *   npm run snow:e2e:smoke -- --download-check
 *     # prove GET /v1/artifacts/:id/download with last live MP4 (no Runware)
 *
 * Human browser E2E (wrangler already up — do not assume):
 *   1. Google login on web (:5173)
 *   2. Markets → open snow Crew
 *   3. Upload design/snow/*.jpg → Execute / 開始製作
 *   4. Wait for TaskPage succeeded
 *   5. Download MP4 → play (~5s + BGM)
 *
 * Writes metadata under `.scratch/snow-e2e/` (gitignored). Never writes API keys.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../worker/src/app.ts';
import { clearProviderRegistryOverride } from '../worker/src/providers/registry.ts';
import { PLATFORM_ASSET_SNOW_BGM } from '../worker/src/media/video-process-runtime.ts';
import { computeSnowQuote } from '../worker/src/pricing/service.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import { createTaskFromQuote, getTask } from '../worker/src/tasks/service.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import {
  createTestDatabase,
  createTestEnv,
  seedAuthSession,
} from '../worker/src/test/sqlite-db.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.scratch/snow-e2e');
const DEFAULT_JPG = join(root, 'design/snow/IMG20260718093213.jpg');
const FALLBACK_JPG = join(root, '.scratch/video-smoke/input-480.jpg');
const BGM_FILE = join(root, 'design/snow/music.mp3');

const args = new Set(process.argv.slice(2));
const checkOnly = args.has('--check');
const live = args.has('--live');
const downloadCheck = args.has('--download-check');

const MIN_DOWNLOAD_BYTES = 1024;

type KeySource = '.dev.vars' | '.env' | 'process.env' | null;

function loadEnvKey(name: string): { value: string | undefined; source: KeySource } {
  if (process.env[name]?.trim()) {
    return { value: process.env[name]!.trim(), source: 'process.env' };
  }
  for (const file of ['.dev.vars', '.env'] as const) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (key !== name) continue;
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

function keyPresentInFile(file: '.dev.vars' | '.env', name: string): boolean {
  const path = join(root, file);
  if (!existsSync(path)) return false;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith(`${name}=`) && trimmed.length > name.length + 1) {
      const val = trimmed.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, '');
      return val.length > 0;
    }
  }
  return false;
}

async function pingVideoProcessor(baseUrl: string): Promise<{ ok: boolean; detail: string }> {
  const url = `${baseUrl.replace(/\/$/, '')}/health`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status} from ${url}` };
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    if (body?.ok !== true) return { ok: false, detail: `unexpected body from ${url}` };
    return { ok: true, detail: url };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

async function pingApi(baseUrl: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(baseUrl.replace(/\/$/, '') + '/', {
      signal: AbortSignal.timeout(2000),
    });
    return { ok: res.status < 500, detail: `HTTP ${res.status}` };
  } catch (err) {
    return {
      ok: false,
      detail: `unreachable (${err instanceof Error ? err.message : String(err)}) — start with: npm run dev`,
    };
  }
}

function pickJpg(): string {
  const fromEnv = process.env.SNOW_SMOKE_JPG?.trim();
  if (fromEnv) {
    const abs = fromEnv.startsWith('/') ? fromEnv : join(root, fromEnv);
    if (existsSync(abs)) return abs;
  }
  if (existsSync(DEFAULT_JPG)) return DEFAULT_JPG;
  if (existsSync(FALLBACK_JPG)) return FALLBACK_JPG;
  return DEFAULT_JPG;
}

function writeManifest(name: string, data: unknown) {
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, name);
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
  return path;
}

async function runFailClosed(): Promise<{
  ok: boolean;
  task_status?: string;
  error_code?: string;
  reserved_credits?: number;
  artifact_count?: number;
}> {
  resetInlineTaskQueue();
  clearProviderRegistryOverride();
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    // Explicitly no RUNWARE_API_KEY
    VIDEO_PROCESSOR_HTTP_URL: 'http://127.0.0.1:8791',
  });
  delete (env as { RUNWARE_API_KEY?: string }).RUNWARE_API_KEY;

  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  const quote = await createQuote(
    db,
    'test-user-1',
    'crew',
    'official.snow-scene-short',
    { asset_ids: ['asset-missing'] },
    'test',
  );

  let thrown: string | undefined;
  try {
    await createTaskFromQuote(env, 'test-user-1', quote.id, {
      asset_ids: ['asset-missing'],
    });
  } catch (err) {
    thrown = err instanceof Error ? err.message : String(err);
  }

  const failed = await db
    .prepare(
      `SELECT id, status FROM tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
    .bind('test-user-1')
    .first<{ id: string; status: string }>();

  const event = failed
    ? await db
        .prepare(
          `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.failed' LIMIT 1`,
        )
        .bind(failed.id)
        .first<{ payload_json: string }>()
    : null;

  const wallet = await db
    .prepare(`SELECT reserved_credits FROM wallets WHERE user_id = ?`)
    .bind('test-user-1')
    .first<{ reserved_credits: number }>();

  const artifacts = failed
    ? await db
        .prepare(`SELECT COUNT(*) AS n FROM artifacts WHERE task_id = ?`)
        .bind(failed.id)
        .first<{ n: number }>()
    : null;

  db.close();

  const errorCode =
    event?.payload_json && event.payload_json.includes('RUNWARE_API_KEY_MISSING')
      ? 'RUNWARE_API_KEY_MISSING'
      : thrown;

  const ok =
    thrown === 'RUNWARE_API_KEY_MISSING' &&
    failed?.status === 'failed' &&
    errorCode === 'RUNWARE_API_KEY_MISSING' &&
    Number(wallet?.reserved_credits ?? -1) === 0 &&
    Number(artifacts?.n ?? -1) === 0;

  return {
    ok,
    task_status: failed?.status,
    error_code: errorCode,
    reserved_credits: Number(wallet?.reserved_credits ?? -1),
    artifact_count: Number(artifacts?.n ?? -1),
  };
}

async function assertArtifactDownload(
  env: ReturnType<typeof createTestEnv>,
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  artifactId: string,
): Promise<{ ok: boolean; status: number; bytes: number; error?: string }> {
  const auth = await seedAuthSession(db, env, 'test-user-1');
  const response = await app.request(
    `/v1/artifacts/${artifactId}/download`,
    { headers: { Cookie: auth.cookie } },
    env,
  );
  if (response.status !== 200) {
    const bodyText = await response.text().catch(() => '');
    return {
      ok: false,
      status: response.status,
      bytes: 0,
      error: `download HTTP ${response.status}${bodyText ? `: ${bodyText.slice(0, 200)}` : ''}`,
    };
  }
  const buf = new Uint8Array(await response.arrayBuffer());
  const ct = response.headers.get('Content-Type') ?? '';
  if (!ct.includes('video/mp4')) {
    return {
      ok: false,
      status: response.status,
      bytes: buf.byteLength,
      error: `unexpected Content-Type: ${ct}`,
    };
  }
  if (buf.byteLength < MIN_DOWNLOAD_BYTES) {
    return {
      ok: false,
      status: response.status,
      bytes: buf.byteLength,
      error: `download bytes ${buf.byteLength} < ${MIN_DOWNLOAD_BYTES}`,
    };
  }
  return { ok: true, status: response.status, bytes: buf.byteLength };
}

/** Rehydrate last live muxed MP4 into test env and hit authenticated download (no Runware). */
async function runDownloadCheck(): Promise<{
  ok: boolean;
  artifact_id?: string;
  task_id?: string;
  download_bytes?: number;
  download_status?: number;
  source_mp4?: string;
  error?: string;
}> {
  const manifestPath = join(outDir, 'live-result.json');
  if (!existsSync(manifestPath)) {
    return { ok: false, error: 'missing .scratch/snow-e2e/live-result.json — run --live first' };
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    ok?: boolean;
    task_id?: string;
    artifact_ids?: string[];
    artifact_path?: string;
  };
  const artifactId = manifest.artifact_ids?.[0];
  const mp4Path =
    manifest.artifact_path && existsSync(manifest.artifact_path)
      ? manifest.artifact_path
      : join(outDir, `snow-${(manifest.task_id ?? '').slice(0, 8)}.mp4`);
  if (!artifactId) {
    return { ok: false, error: 'live-result.json missing artifact_ids[0]' };
  }
  if (!existsSync(mp4Path)) {
    return {
      ok: false,
      error: `live MP4 gone from disk (${mp4Path}) — re-run --live or restore artifact`,
    };
  }
  if (manifest.ok !== true) {
    return { ok: false, error: 'last live-result was not ok' };
  }

  const bytes = readFileSync(mp4Path);
  if (bytes.byteLength < MIN_DOWNLOAD_BYTES) {
    return { ok: false, error: `source MP4 too small: ${bytes.byteLength}` };
  }

  const db = await createTestDatabase(true);
  const env = createTestEnv(db, { ENVIRONMENT: 'test' });
  const objectKey = `users/test-user-1/artifacts/${artifactId}/snow.mp4`;
  const now = new Date().toISOString();
  const taskId = manifest.task_id ?? null;

  try {
    await db
      .prepare(
        `INSERT INTO artifacts (id, user_id, task_id, title, artifact_type, status, created_at)
         VALUES (?, 'test-user-1', ?, 'video_mp4', 'video_mp4', 'active', ?)`,
      )
      .bind(artifactId, taskId, now)
      .run();
    await db
      .prepare(
        `INSERT INTO artifact_versions (id, artifact_id, version, object_key, mime_type, created_at)
         VALUES (?, ?, 1, ?, 'video/mp4', ?)`,
      )
      .bind(crypto.randomUUID(), artifactId, objectKey, now)
      .run();
    await env.ASSETS.put(objectKey, bytes);

    const download = await assertArtifactDownload(env, db, artifactId);
    return {
      ok: download.ok,
      artifact_id: artifactId,
      task_id: manifest.task_id,
      download_bytes: download.bytes,
      download_status: download.status,
      source_mp4: mp4Path.replace(root + '/', ''),
      error: download.error,
    };
  } finally {
    db.close();
  }
}

async function runLive(
  runwareKey: string,
  videoProcessorUrl: string,
  jpgPath: string,
): Promise<{
  ok: boolean;
  quote_id?: string;
  task_id?: string;
  status?: string;
  max_reserved_credits?: number;
  catalog_version?: string;
  snapshot_hash?: string | null;
  artifact_ids?: string[];
  artifact_bytes?: number;
  artifact_path?: string;
  download_ok?: boolean;
  download_bytes?: number;
  download_status?: number;
  error?: string;
  phases?: string[];
  elapsed_ms?: number;
}> {
  resetInlineTaskQueue();
  clearProviderRegistryOverride();

  const jpg = readFileSync(jpgPath);
  const bgm = readFileSync(BGM_FILE);
  const db = await createTestDatabase(true);
  const env = createTestEnv(db, {
    ENVIRONMENT: 'test',
    RUNWARE_API_KEY: runwareKey,
    VIDEO_PROCESSOR_HTTP_URL: videoProcessorUrl,
  });

  // Seed platform BGM into in-memory R2 (same key as assets:seed:local).
  await env.ASSETS.put(PLATFORM_ASSET_SNOW_BGM, bgm);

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

  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });

  const t0 = Date.now();
  try {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { asset_ids: [assetId] },
      'test',
    );
    const snowCeiling = computeSnowQuote().max_reserved_credits;
    if (quote.max_reserved_credits !== snowCeiling) {
      throw new Error(
        `QUOTE_CEILING_MISMATCH: got ${quote.max_reserved_credits} expected ${snowCeiling}`,
      );
    }
    if (quote.max_reserved_credits === 210_000) {
      throw new Error('QUOTE_STILL_LEGACY_210k');
    }

    const quoteRow = await db
      .prepare(`SELECT route_snapshot_json FROM quotes WHERE id = ?`)
      .bind(quote.id)
      .first<{ route_snapshot_json: string }>();
    const snap = JSON.parse(quoteRow!.route_snapshot_json) as {
      catalog_version?: string;
      snapshot_hash?: string;
    };

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      asset_ids: [assetId],
    });
    const finalTask = (await getTask(db, 'test-user-1', task.id)) ?? task;
    const elapsed_ms = Date.now() - t0;

    const failedEvent = await db
      .prepare(
        `SELECT payload_json FROM task_events
         WHERE task_id = ? AND event_type = 'task.failed'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(finalTask.id)
      .first<{ payload_json: string }>();
    const progressEvents = await db
      .prepare(
        `SELECT payload_json FROM task_events
         WHERE task_id = ? AND event_type = 'step.progress'
         ORDER BY created_at ASC`,
      )
      .bind(finalTask.id)
      .all<{ payload_json: string }>();
    const phases = (progressEvents.results ?? [])
      .map((row) => {
        try {
          return (JSON.parse(row.payload_json) as { phase?: string }).phase;
        } catch {
          return undefined;
        }
      })
      .filter((p): p is string => Boolean(p));

    let failDetail: string | undefined;
    if (failedEvent?.payload_json) {
      try {
        const payload = JSON.parse(failedEvent.payload_json) as {
          error?: string;
          error_code?: string;
          message?: string;
        };
        failDetail =
          payload.error_code || payload.error || payload.message || failedEvent.payload_json;
      } catch {
        failDetail = failedEvent.payload_json;
      }
    }

    let artifact_bytes: number | undefined;
    let artifact_path: string | undefined;
    let download_ok: boolean | undefined;
    let download_bytes: number | undefined;
    let download_status: number | undefined;
    let download_error: string | undefined;
    if (finalTask.status === 'succeeded' && finalTask.output_artifact_ids?.[0]) {
      const artifactId = finalTask.output_artifact_ids[0];
      const art = await db
        .prepare(
          `SELECT v.object_key FROM artifact_versions v
           WHERE v.artifact_id = ? ORDER BY v.version DESC LIMIT 1`,
        )
        .bind(artifactId)
        .first<{ object_key: string }>();
      if (art?.object_key) {
        const obj = await env.ASSETS.get(art.object_key);
        if (obj?.body) {
          const bytes =
            obj.body instanceof Uint8Array
              ? obj.body
              : new Uint8Array(obj.body as ArrayBuffer);
          artifact_bytes = bytes.byteLength;
          mkdirSync(outDir, { recursive: true });
          artifact_path = join(outDir, `snow-${finalTask.id.slice(0, 8)}.mp4`);
          writeFileSync(artifact_path, bytes);
        }
      }
      // Same auth as unit tests: session cookie → GET /v1/artifacts/:id/download
      const download = await assertArtifactDownload(env, db, artifactId);
      download_ok = download.ok;
      download_bytes = download.bytes;
      download_status = download.status;
      download_error = download.error;
    }

    db.close();

    const r2Ok = (artifact_bytes ?? 0) >= MIN_DOWNLOAD_BYTES;
    const httpOk = download_ok === true;
    return {
      ok: finalTask.status === 'succeeded' && r2Ok && httpOk,
      quote_id: quote.id,
      task_id: finalTask.id,
      status: finalTask.status,
      max_reserved_credits: quote.max_reserved_credits,
      catalog_version: snap.catalog_version,
      snapshot_hash: snap.snapshot_hash ?? null,
      artifact_ids: finalTask.output_artifact_ids,
      artifact_bytes,
      artifact_path,
      download_ok,
      download_bytes,
      download_status,
      elapsed_ms,
      phases,
      error:
        finalTask.status !== 'succeeded'
          ? failDetail || finalTask.error_code || finalTask.status
          : !r2Ok
            ? `artifact_bytes ${artifact_bytes ?? 0} < ${MIN_DOWNLOAD_BYTES}`
            : !httpOk
              ? download_error || 'download endpoint failed'
              : undefined,
    };
  } catch (err) {
    db.close();
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      elapsed_ms: Date.now() - t0,
    };
  }
}

async function main() {
  const runware = loadEnvKey('RUNWARE_API_KEY');
  const vpUrl =
    loadEnvKey('VIDEO_PROCESSOR_HTTP_URL').value ||
    loadEnvKey('SNOW_MUX_HTTP_URL').value ||
    'http://127.0.0.1:8791';
  const apiUrl = loadEnvKey('PUBLIC_API_URL').value || 'http://localhost:8787';
  const jpgPath = pickJpg();
  const hasDevVars = existsSync(join(root, '.dev.vars'));
  const runwareInDevVars = keyPresentInFile('.dev.vars', 'RUNWARE_API_KEY');
  const runwareInEnv = keyPresentInFile('.env', 'RUNWARE_API_KEY');

  if (downloadCheck) {
    console.log('=== Task 11 download check (last live MP4 → GET /v1/artifacts/:id/download) ===');
    const result = await runDownloadCheck();
    const path = writeManifest('download-check.json', {
      at: new Date().toISOString(),
      ...result,
    });
    console.log(`Wrote ${path}`);
    if (!result.ok) {
      console.error(`✗ download-check failed: ${result.error}`);
      process.exit(1);
    }
    console.log(
      `✓ download HTTP ${result.download_status} bytes=${result.download_bytes} artifact=${result.artifact_id}`,
    );
    console.log(`  source: ${result.source_mp4}`);
    console.log('  auth: session cookie (seedAuthSession / btai_session) — same as unit tests');
    process.exit(0);
  }

  console.log('=== Task 11 Snow E2E smoke — prerequisites ===');

  const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

  checks.push({
    name: 'RUNWARE_API_KEY',
    ok: Boolean(runware.value),
    detail: runware.value
      ? `present (${runware.source}, len=${runware.value.length})`
      : 'MISSING — set in `.dev.vars` (preferred for wrangler) or `.env`',
  });

  if (hasDevVars && runwareInEnv && !runwareInDevVars) {
    checks.push({
      name: 'RUNWARE_in_.dev.vars',
      ok: false,
      detail:
        '`.dev.vars` exists without RUNWARE_API_KEY — Wrangler ignores `.env`. Copy the key into `.dev.vars` and restart `npm run dev`.',
    });
  } else if (hasDevVars && runwareInDevVars) {
    checks.push({
      name: 'RUNWARE_in_.dev.vars',
      ok: true,
      detail: 'wrangler will see the key',
    });
  }

  checks.push({
    name: 'VIDEO_PROCESSOR_HTTP_URL',
    ok: Boolean(vpUrl),
    detail: vpUrl,
  });

  const vp = await pingVideoProcessor(vpUrl);
  checks.push({
    name: 'video_processor_reachable',
    ok: vp.ok,
    detail: vp.ok
      ? vp.detail
      : `${vp.detail} — start: npm run video-processor:server (or skip live)`,
  });

  checks.push({
    name: 'design/snow/music.mp3',
    ok: existsSync(BGM_FILE),
    detail: BGM_FILE,
  });

  checks.push({
    name: 'snow_jpg',
    ok: existsSync(jpgPath),
    detail: jpgPath,
  });

  const api = await pingApi(apiUrl);
  checks.push({
    name: 'local_api_optional',
    ok: true, // optional — do not fail gate
    detail: api.ok
      ? `${apiUrl} ${api.detail}`
      : `${apiUrl} ${api.detail}`,
  });

  for (const c of checks) {
    console.log(`${c.ok ? '✓' : '✗'} ${c.name}: ${c.detail}`);
  }

  const prereqPath = writeManifest('prereqs.json', {
    at: new Date().toISOString(),
    checks: checks.map(({ name, ok, detail }) => ({ name, ok, detail })),
    notes: [
      'Wrangler uses `.dev.vars` INSTEAD of `.env` when present.',
      'Seed BGM for wrangler Tasks: npm run assets:seed:local',
      'Human checklist: seed → video-processor:server → npm run dev → web upload → download',
    ],
  });
  console.log(`Wrote ${prereqPath}`);

  if (checkOnly) {
    const hardFail = checks.filter(
      (c) =>
        !c.ok &&
        c.name !== 'local_api_optional' &&
        c.name !== 'video_processor_reachable' &&
        c.name !== 'RUNWARE_API_KEY' &&
        c.name !== 'RUNWARE_in_.dev.vars',
    );
    // --check: soft on missing key (document only)
    if (hardFail.length) {
      console.error('Prereq hard failures:', hardFail.map((c) => c.name).join(', '));
      process.exit(1);
    }
    if (!runware.value) {
      console.log(
        '\nSoft skip: RUNWARE_API_KEY missing. Add to `.dev.vars` then:\n  npm run snow:e2e:smoke -- --live',
      );
      process.exit(0);
    }
    console.log('Prereqs OK. Run live with: npm run snow:e2e:smoke -- --live');
    process.exit(0);
  }

  console.log('\n=== Fail-closed (no RUNWARE key on task env) ===');
  const closed = await runFailClosed();
  const closedPath = writeManifest('fail-closed.json', {
    at: new Date().toISOString(),
    ...closed,
  });
  console.log(
    closed.ok
      ? `✓ fail-closed: task=${closed.task_status} error=${closed.error_code} reserved=0 artifacts=0`
      : `✗ fail-closed unexpected: ${JSON.stringify(closed)}`,
  );
  console.log(`Wrote ${closedPath}`);
  if (!closed.ok) {
    process.exit(1);
  }

  if (!live) {
    console.log('\nDone (prereq + fail-closed). For live Runware Quote→Task:');
    console.log('  npm run snow:e2e:smoke -- --live');
    console.log('Requires: RUNWARE_API_KEY + npm run video-processor:server');
    if (!runware.value) {
      console.log(
        '\nSoft note: RUNWARE_API_KEY missing — live path will not run until set.',
      );
      process.exit(0);
    }
    process.exit(0);
  }

  // --live
  if (!runware.value) {
    console.error('\nLIVE BLOCKED: RUNWARE_API_KEY missing.');
    console.error('Instructions:');
    console.error('  1. Add RUNWARE_API_KEY=... to `.dev.vars` (and optionally `.env`)');
    console.error('  2. Restart wrangler after editing `.dev.vars`');
    console.error('  3. Re-run: npm run snow:e2e:smoke -- --live');
    console.error('No mock artifact written.');
    writeManifest('live-blocked.json', {
      at: new Date().toISOString(),
      reason: 'RUNWARE_API_KEY_MISSING',
      mock_success: false,
    });
    process.exit(2);
  }

  if (!vp.ok) {
    console.error('\nLIVE BLOCKED: video_processor not reachable.');
    console.error('  npm run video-processor:server');
    console.error(`  VIDEO_PROCESSOR_HTTP_URL=${vpUrl}`);
    writeManifest('live-blocked.json', {
      at: new Date().toISOString(),
      reason: 'VIDEO_PROCESSOR_UNREACHABLE',
      detail: vp.detail,
      mock_success: false,
    });
    process.exit(2);
  }

  if (!existsSync(jpgPath) || !existsSync(BGM_FILE)) {
    console.error('LIVE BLOCKED: missing JPG or design/snow/music.mp3');
    process.exit(2);
  }

  console.log('\n=== Live Quote→Task (Runware P-full + mux) ===');
  console.log(`JPG: ${jpgPath}`);
  console.log(`video_processor: ${vpUrl}`);
  console.log('(This calls Runware — may take several minutes.)');

  const result = await runLive(runware.value, vpUrl, jpgPath);
  const livePath = writeManifest('live-result.json', {
    at: new Date().toISOString(),
    jpg: jpgPath.replace(root + '/', ''),
    video_processor: vpUrl,
    // never persist key
    runware_key_present: true,
    ...result,
  });
  console.log(`Wrote ${livePath}`);

  if (!result.ok) {
    console.error(`✗ live failed: ${result.error ?? result.status}`);
    process.exit(1);
  }

  console.log(
    `✓ live succeeded task=${result.task_id} credits_ceiling=${result.max_reserved_credits} bytes=${result.artifact_bytes} download_bytes=${result.download_bytes} ${result.elapsed_ms}ms`,
  );
  if (result.artifact_path) console.log(`  artifact: ${result.artifact_path}`);
  console.log(
    `  download: HTTP ${result.download_status} ok=${result.download_ok} (GET /v1/artifacts/:id/download + session cookie)`,
  );
  console.log('\nOptional human UI: TaskPage download after Google login (see tasks/todo.md checklist).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
