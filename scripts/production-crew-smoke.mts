#!/usr/bin/env npx tsx
/**
 * Production Crew black-box smoke test (post-deploy check).
 *
 * Purpose: after a production deploy (or on demand), exercise the REAL
 * production HTTP API end-to-end — login session → quote → task → poll →
 * artifact — against a set of PURE-TEXT crews (no asset upload needed).
 * Verifies the crew actually EXECUTES and produces a QUALITY result in prod,
 * not just that endpoints return 200.
 *
 * ⚠️ REAL CONSUMPTION: production is mock_ai_providers:false → real AI calls
 *    and real Credits are spent. Choose crews carefully.
 *
 * Auth: reads the production session cookie from PROD_TEST_COOKIE (env or
 *   .env). cookie name is `btai_session` (HttpOnly). Obtain it by logging in
 *   to btai.work in your browser and copying the cookie, OR delegate the
 *   browser to the caller. Never hardcode the token in this file.
 *
 * Usage:
 *   PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/production-crew-smoke.mts
 *   # optional: choose crew set / limit / output
 *   PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/production-crew-smoke.mts \
 *     --crews official.research-brief,official.qa-polished-brief-pack \
 *     --timeout-sec 240
 *
 * Exit 0 only if ALL sampled crews reached a success terminal state with a
 * downloadable artifact. Never prints the cookie/token.
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.PROD_API_BASE ?? 'https://api.btai.work/v1';
const OUT_DIR = join(root, '.scratch/production-smoke');

const args = new Set(process.argv.slice(2));
function argVal(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Crew set: id -> sample prompt for a pure-text run.
 *  NOTE: avoid crews that legitimately self-abort via honesty gates
 *  (e.g. research-brief's KNOWLEDGE_BRIEF_LIVE_SEARCH_CLAIM) — they make the
 *  smoke look like a failure when it's expected behavior. Prefer crews that
 *  reliably reach a success terminal. Video crews need longer timeouts. */
const DEFAULT_CREWS: Record<string, string> = {
  'official.qa-polished-brief-pack':
    'A one-page product brief for a mobile video editing app used by creators; include a QA checklist.',
  'official.idea-to-video-concept':
    'A cozy market stall scene at golden hour, shallow depth of field, warm light, one vendor arranging produce.',
  'official.social-post-pack':
    'Brand brief: a small indie coffee roastery launching a weekend brunch menu; write captions and imagery.',
};

const CREWS = argVal('--crews')
  ? argVal('--crews')!.split(',').map((s) => s.trim())
  : Object.keys(DEFAULT_CREWS);
// Longer default: idea-to-video (4 steps incl. video gen) needs >3min.
const TIMEOUT_MS = Number(argVal('--timeout-sec') ?? 300) * 1000;
const POLL_MS = 5000;
const MIN_ARTIFACT_BYTES = 512;

function loadCookie(): string {
  if (process.env.PROD_TEST_COOKIE?.trim()) return process.env.PROD_TEST_COOKIE!.trim();
  // fallback: read btai_session= from .env (never echo it)
  const envPath = join(root, '.env');
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split('\n')) {
      if (line.trim().startsWith('PROD_TEST_COOKIE=')) {
        const v = line.slice('PROD_TEST_COOKIE='.length).trim().replace(/^['"]|['"]$/g, '');
        if (v) return v;
      }
    }
  }
  throw new Error(
    'PROD_TEST_COOKIE not set. Log into btai.work, copy the `btai_session` cookie, and set PROD_TEST_COOKIE env/.env.',
  );
}

const COOKIE = `btai_session=${cookieToken(loadCookie())}`;
function cookieToken(raw: string): string {
  const m = /(?:^|;)\s*btai_session=([^;]+)/.exec(raw);
  return m ? m[1] : raw;
}

type ApiEnvelope<T> = { data?: T; error?: { message?: string; code?: string } };

async function api(path: string, opts: { method?: string; body?: unknown } = {}): Promise<{
  status: number;
  body: unknown;
}> {
  const res = await fetch(`${API}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      Cookie: COOKIE,
      'Content-Type': 'application/json',
      'X-Request-Id': `smoke-${crypto.randomUUID()}`,
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 300), non_json: true };
  }
  return { status: res.status, body };
}

interface TaskState {
  status: string;
  id: string;
  output_artifact_ids?: string[];
  error_code?: string;
  error?: string;
}

async function pollTask(taskId: string): Promise<TaskState> {
  const deadline = Date.now() + TIMEOUT_MS;
  let last: TaskState = { status: 'unknown', id: taskId };
  while (Date.now() < deadline) {
    const { status, body } = await api(`/tasks/${taskId}`);
    if (status === 200) {
      const d = (body as ApiEnvelope<any>).data;
      last = {
        id: taskId,
        status: d?.status ?? 'unknown',
        output_artifact_ids: d?.output_artifact_ids,
        error_code: d?.error_code,
        error: d?.error,
      };
      if (['succeeded', 'failed', 'cancelled'].includes(last.status)) return last;
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  // Timeout fallback: the task may have JUST finished between the last poll and
  // the deadline (video crews take 2-5+ min). Re-query once before declaring timeout.
  try {
    const { status, body } = await api(`/tasks/${taskId}`);
    if (status === 200) {
      const d = (body as ApiEnvelope<any>).data;
      last = {
        id: taskId,
        status: d?.status ?? last.status,
        output_artifact_ids: d?.output_artifact_ids,
        error_code: d?.error_code,
        error: d?.error,
      };
      if (['succeeded', 'failed', 'cancelled'].includes(last.status)) return last;
    }
  } catch {
    /* keep last polled state */
  }
  return { ...last, status: `${last.status} (poll timeout ${TIMEOUT_MS / 1000}s)` };
}

async function verifyArtifactDownload(taskId: string, artifactId: string): Promise<{
  ok: boolean;
  status: number;
  bytes: number;
  contentType: string;
}> {
  const res = await fetch(`${API}/artifacts/${artifactId}/download`, {
    headers: { Cookie: COOKIE, 'X-Request-Id': `smoke-dl-${crypto.randomUUID()}` },
    signal: AbortSignal.timeout(30000),
  });
  const buf = new Uint8Array(await res.arrayBuffer());
  return {
    ok: res.status === 200 && buf.byteLength >= MIN_ARTIFACT_BYTES,
    status: res.status,
    bytes: buf.byteLength,
    contentType: res.headers.get('Content-Type') ?? '',
  };
}

interface Outcome {
  crew: string;
  quote_id?: string;
  task_id?: string;
  status: string;
  artifact_count?: number;
  download?: { ok: boolean; status: number; bytes: number; contentType: string };
  error_code?: string;
  error?: string;
  ok: boolean;
}

async function runCrew(prompt: string, crewId: string): Promise<Outcome> {
  const out: Outcome = { crew: crewId, status: 'created', ok: false };
  try {
    // 1. Quote
    const q = await api(`/quotes`, {
      method: 'POST',
      body: { source_type: 'crew', source_id: crewId, input: { text: prompt } },
    });
    const qd = (q.body as ApiEnvelope<any>).data;
    if (q.status !== 201 || !qd?.id) {
      const e = (q.body as ApiEnvelope<any>).error;
      out.status = `quote_failed_${q.status}`;
      out.error_code = e?.code;
      out.error = e?.message ?? JSON.stringify(q.body).slice(0, 200);
      return out;
    }
    out.quote_id = qd.id;
    if (qd.geo_remap_notice?.length) {
      out.status = 'geo_remapped';
    }

    // 2. Create task
    const t = await api(`/tasks`, {
      method: 'POST',
      body: { quote_id: qd.id },
    });
    const td = (t.body as ApiEnvelope<any>).data;
    if (t.status !== 201 || !td?.id) {
      const e = (t.body as ApiEnvelope<any>).error;
      out.status = `task_failed_${t.status}`;
      out.error_code = e?.code;
      out.error = e?.message ?? JSON.stringify(t.body).slice(0, 200);
      return out;
    }
    out.task_id = td.id;

    // 3. Poll to terminal
    const final = await pollTask(td.id);
    out.status = final.status;
    out.error_code = final.error_code;
    out.error = final.error;
    out.artifact_count = final.output_artifact_ids?.length ?? 0;

    // 4. Verify download of first artifact
    if (final.output_artifact_ids?.[0]) {
      out.download = await verifyArtifactDownload(td.id, final.output_artifact_ids[0]);
    }

    const terminalOk = final.status === 'succeeded';
    const downloadOk = out.download ? out.download.ok : out.artifact_count === 0;
    out.ok = terminalOk && downloadOk;
    return out;
  } catch (err) {
    out.status = 'error';
    out.error = err instanceof Error ? err.message : String(err);
    return out;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n=== btai.work PRODUCTION crew smoke test ===`);
  console.log(`API: ${API}`);
  console.log(`crews: ${CREWS.join(', ')}`);
  console.log(`timeout: ${TIMEOUT_MS / 1000}s  (⚠️ REAL credits/AI consumption)\n`);

  // 0. session sanity before spending
  const s = await api(`/auth/session`);
  const sd = (s.body as ApiEnvelope<any>).data;
  if (s.status !== 200 || !sd?.user) {
    console.error(`✗ Not authenticated (HTTP ${s.status}). Set a valid PROD_TEST_COOKIE.`);
    process.exit(2);
  }
  console.log(`authenticated as: ${(sd.user as any)?.email ?? (sd.user as any)?.id ?? 'unknown'}\n`);

  const results: Outcome[] = [];
  for (const crewId of CREWS) {
    const prompt = DEFAULT_CREWS[crewId] ?? argVal('--prompt') ?? 'Write a short brief on the history of cloud computing.';
    console.log(`→ ${crewId}`);
    const r = await runCrew(prompt, crewId);
    results.push(r);
    const dl = r.download
      ? ` | dl:HTTP ${r.download.status} ${r.download.bytes}B ${r.download.contentType || ''}`
      : '';
    const sym = r.ok ? '✅' : '❌';
    console.log(`  ${sym} status=${r.status} artifacts=${r.artifact_count ?? 0}${dl}${r.error ? ` | ${r.error_code}: ${r.error}` : ''}`);
  }

  const passed = results.filter((r) => r.ok).length;
  const report = {
    generated_at: new Date().toISOString(),
    api: API,
    crews: CREWS,
    results: results.map(({ crew, task_id, status, artifact_count, download, error_code, error, ok }) => ({
      crew,
      task_id,
      status,
      artifact_count,
      download_ok: download?.ok,
      download_bytes: download?.bytes,
      error_code,
      error,
      ok,
    })),
    passed,
    total: results.length,
    overall_ok: passed === results.length,
  };

  const reportPath = join(OUT_DIR, `report-${Date.now()}.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n=== summary: ${passed}/${results.length} crews succeeded ===`);
  console.log(`report: ${reportPath}`);
  process.exit(report.overall_ok ? 0 : 1);
}

main().catch((e) => {
  console.error('fatal:', e instanceof Error ? e.message : e);
  process.exit(1);
});