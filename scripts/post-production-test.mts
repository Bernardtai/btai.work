#!/usr/bin/env npx tsx
/**
 * Post-production acceptance orchestrator (Cloudflare-first Planner + Crew execute).
 *
 * Two stages, same PROD_TEST_COOKIE:
 *   A. Build Crew — Grill → build-crew; assert text steps prefer glm-4.7-flash (not gemini)
 *   B. Run Crew — spawn production-crew-smoke.mts (default: official.qa-polished-brief-pack)
 *
 * Optional: --d1 queries production planner_attempts for CF-first primary success.
 * Optional: --skip-execute skips stage B (Planner-only).
 * Optional: --full / --crews … forwarded to smoke.
 *
 * Usage:
 *   PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/post-production-test.mts
 *   PROD_TEST_COOKIE='...' npx tsx scripts/post-production-test.mts --d1
 *   PROD_TEST_COOKIE='...' npx tsx scripts/post-production-test.mts --full
 *
 * Exit 0 = all stages pass.
 * Exit 1 = Planner / Crew / D1 failure (diagnostics printed).
 * Exit 2 = not authenticated.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { opaqueWorkerRef } from '../worker/src/catalog/projection.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.PROD_API_BASE ?? 'https://api.btai.work/v1';
const OUT_DIR = join(root, '.scratch/production-smoke');

const hasFlag = (name: string) => process.argv.includes(name);
function argVal(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const WANT_D1 = hasFlag('--d1');
const SKIP_EXECUTE = hasFlag('--skip-execute');

/** Catalog worker ids we assert on (opaque refs computed at runtime). */
const GLM_TEXT_WORKER_IDS = [
  'writer.mid.glm-4.7-flash',
  'researcher.junior.glm-4.7-flash',
  'quality_inspector.junior.glm-4.7-flash',
] as const;
const GEMINI_WRITER_ID = 'writer.mid.gemini-3.5-flash-lite';

function loadCookie(): string {
  if (process.env.PROD_TEST_COOKIE?.trim()) return process.env.PROD_TEST_COOKIE!.trim();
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
    'PROD_TEST_COOKIE not set. Log into btai.work, copy `btai_session`, set PROD_TEST_COOKIE in .env.',
  );
}

function cookieToken(raw: string): string {
  const m = /(?:^|;)\s*btai_session=([^;]+)/.exec(raw);
  return m ? m[1] : raw;
}

const COOKIE = `btai_session=${cookieToken(loadCookie())}`;
const HEADERS = {
  Cookie: COOKIE,
  'Content-Type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) post-production-test',
};

async function req<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...HEADERS, ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(60000),
  });
  let body: T;
  try {
    body = (await res.json()) as T;
  } catch {
    body = (await res.text()) as T;
  }
  return { status: res.status, body };
}

function pickChoice(r: any): string | null {
  if (r?.kind !== 'need_clarification') return null;
  const options = r.options ?? [];
  if (!options.length) return null;
  if (r.brief_field === 'deliverable') {
    const pdf = options.find((o: any) => /pdf/i.test(o.id) || /pdf/i.test(o.label ?? ''));
    if (pdf) return pdf.label ?? pdf.id ?? null;
  }
  const rec = options.find((o: any) => o.id === r.recommended_choice_id) ?? options[0];
  return rec?.label ?? rec?.id ?? null;
}

interface StageAResult {
  ok: boolean;
  session_id?: string;
  crew_id?: string;
  steps: Array<{ role_label?: string; worker_ref: string }>;
  has_glm_text: boolean;
  has_gemini_writer: boolean;
  error?: string;
  last_planner_kind?: string;
  build_http?: number;
  build_error?: unknown;
}

async function stageABuildCrew(glmRefs: Set<string>, geminiWriterRef: string): Promise<StageAResult> {
  const initial = '寫一份一頁產品說明 PDF';
  const create = await req<any>('/chats', {
    method: 'POST',
    body: JSON.stringify({ message: initial, title: 'post-production-test' }),
  });
  if (create.status === 401 || create.status === 403) {
    return { ok: false, steps: [], has_glm_text: false, has_gemini_writer: false, error: `auth HTTP ${create.status}` };
  }
  if (create.status !== 201) {
    return {
      ok: false,
      steps: [],
      has_glm_text: false,
      has_gemini_writer: false,
      error: `create session HTTP ${create.status}: ${JSON.stringify(create.body).slice(0, 300)}`,
    };
  }

  const created = ((create.body as any)?.data ?? create.body) as any;
  const sessionId = created?.session?.id ?? created?.id;
  if (!sessionId) {
    return {
      ok: false,
      steps: [],
      has_glm_text: false,
      has_gemini_writer: false,
      error: `no session id: ${JSON.stringify(create.body).slice(0, 300)}`,
    };
  }

  let briefReady = false;
  let lastKind = 'unknown';
  for (let turn = 0; turn < 10; turn++) {
    const m = await req<any>(`/chats/${sessionId}/messages`);
    if (m.status !== 200) {
      return {
        ok: false,
        session_id: sessionId,
        steps: [],
        has_glm_text: false,
        has_gemini_writer: false,
        error: `GET messages HTTP ${m.status}`,
        last_planner_kind: lastKind,
      };
    }
    const md = (m.body as any)?.data ?? m.body;
    const msgs = md?.messages ?? [];
    const last = [...msgs].reverse().find((x: any) => x.role === 'assistant');
    const pr = last?.planner_result ?? last?.plannerResult;
    const parsed = typeof pr === 'string' ? (() => { try { return JSON.parse(pr); } catch { return null; } })() : pr;
    lastKind = parsed?.kind ?? 'none';

    if (parsed?.build_crew_cta) {
      briefReady = true;
      break;
    }
    if (parsed?.kind === 'unavailable' || parsed?.kind === 'error') {
      return {
        ok: false,
        session_id: sessionId,
        steps: [],
        has_glm_text: false,
        has_gemini_writer: false,
        error: `planner kind=${parsed.kind}: ${parsed?.message ?? JSON.stringify(parsed).slice(0, 200)}`,
        last_planner_kind: lastKind,
      };
    }

    const choice = pickChoice(parsed);
    if (!choice) break;
    const p = await req<any>(`/chats/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: choice }),
    });
    if (p.status >= 500 || p.status === 503) {
      const err = (p.body as any)?.error;
      return {
        ok: false,
        session_id: sessionId,
        steps: [],
        has_glm_text: false,
        has_gemini_writer: false,
        error: `Grill turn HTTP ${p.status}: ${err?.code ?? ''} ${err?.message ?? JSON.stringify(p.body).slice(0, 200)}`,
        last_planner_kind: lastKind,
      };
    }
  }

  if (!briefReady) {
    // Still try build-crew — CTA may be server-side after enough slots
  }

  const build = await req<any>(`/chats/${sessionId}/actions/build-crew`, {
    method: 'POST',
    body: JSON.stringify({}),
    headers: { 'Idempotency-Key': `post-prod-${Date.now()}` },
  });
  const bd = (build.body as any)?.data ?? build.body;
  const crew = bd?.crew;
  const steps = (crew?.steps ?? []).map((s: any) => ({
    role_label: s.role_label,
    worker_ref: s.worker_ref,
  }));

  if (build.status !== 201 || !steps.length) {
    const err = (build.body as any)?.error;
    return {
      ok: false,
      session_id: sessionId,
      steps,
      has_glm_text: false,
      has_gemini_writer: false,
      build_http: build.status,
      build_error: err ?? build.body,
      last_planner_kind: lastKind,
      error: `build-crew HTTP ${build.status}: ${err?.code ?? ''} ${err?.message ?? JSON.stringify(build.body).slice(0, 300)}`,
    };
  }

  const refs = steps.map((s: { worker_ref: string }) => s.worker_ref);
  const has_glm_text = refs.some((r: string) => glmRefs.has(r));
  const has_gemini_writer = refs.includes(geminiWriterRef);
  const ok = has_glm_text && !has_gemini_writer;

  return {
    ok,
    session_id: sessionId,
    crew_id: crew?.id,
    steps,
    has_glm_text,
    has_gemini_writer,
    build_http: build.status,
    last_planner_kind: lastKind,
    error: ok
      ? undefined
      : !has_glm_text
        ? 'FAIL: no glm-4.7-flash text worker in built crew steps (CF-first draft miss)'
        : 'FAIL: gemini writer present as default step (should prefer glm)',
  };
}

interface D1Check {
  ok: boolean;
  skipped?: boolean;
  rows?: unknown[];
  error?: string;
}

function stageD1Check(): D1Check {
  const sql =
    "SELECT attempt_no, provider, logical_model_id, provider_model_id, outcome, operation, latency_ms, created_at FROM planner_attempts ORDER BY created_at DESC LIMIT 5";
  const r = spawnSync(
    'npx',
    [
      'wrangler',
      'd1',
      'execute',
      'btai-work-v2',
      '--remote',
      '--env',
      'production',
      '--config',
      'wrangler.jsonc',
      '--command',
      sql,
      '--json',
    ],
    { cwd: root, encoding: 'utf8', timeout: 120000 },
  );
  if (r.status !== 0) {
    return {
      ok: false,
      error: `wrangler d1 failed (exit ${r.status}): ${(r.stderr || r.stdout || '').slice(0, 500)}`,
    };
  }
  let parsed: any;
  try {
    parsed = JSON.parse(r.stdout);
  } catch {
    return { ok: false, error: `d1 output not JSON: ${r.stdout.slice(0, 300)}` };
  }
  // wrangler --json shape: [{ results: [...], success: true }] or { results: [...] }
  const results =
    Array.isArray(parsed)
      ? (parsed[0]?.results ?? parsed[0]?.result?.[0]?.results ?? [])
      : (parsed?.results ?? parsed?.result?.[0]?.results ?? []);
  const rows = Array.isArray(results) ? results : [];
  if (!rows.length) {
    return { ok: false, rows, error: 'no planner_attempts rows (deployed Planner may not have run yet)' };
  }
  const primary = rows.find(
    (row: any) =>
      Number(row.attempt_no) === 1 &&
      row.provider === 'workers-ai' &&
      row.outcome === 'success' &&
      String(row.provider_model_id ?? '').includes('glm-4.7-flash'),
  );
  if (!primary) {
    return {
      ok: false,
      rows,
      error:
        'CF-first FAIL: latest attempts lack attempt_no=1 + workers-ai + glm-4.7-flash + success (see rows)',
    };
  }
  return { ok: true, rows };
}

function stageBExecute(): { ok: boolean; exit_code: number; error?: string } {
  const forward: string[] = [];
  if (hasFlag('--full')) forward.push('--full');
  const crews = argVal('--crews');
  if (crews) {
    forward.push('--crews', crews);
  }
  const timeout = argVal('--timeout-sec');
  if (timeout) {
    forward.push('--timeout-sec', timeout);
  }

  const r = spawnSync('npx', ['tsx', 'scripts/production-crew-smoke.mts', ...forward], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
    stdio: 'inherit',
    timeout: 900000,
  });
  const code = r.status ?? 1;
  if (code === 2) {
    return { ok: false, exit_code: 2, error: 'smoke: not authenticated' };
  }
  if (code !== 0) {
    return {
      ok: false,
      exit_code: code,
      error: 'smoke: one or more crews failed (see stdout + .scratch/production-smoke/report-*.json)',
    };
  }
  return { ok: true, exit_code: 0 };
}

async function main(): Promise<number> {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n=== btai.work POST-PRODUCTION test ===`);
  console.log(`API: ${API}`);
  console.log(`stages: A=build-crew(glm)  B=execute${!SKIP_EXECUTE ? '' : ' (skipped)'}  ${WANT_D1 ? 'D1=on' : 'D1=off'}\n`);

  // Auth gate
  const s = await req<any>('/auth/session');
  const sd = (s.body as any)?.data ?? s.body;
  if (s.status !== 200 || !sd?.user) {
    console.error(`✗ Not authenticated (HTTP ${s.status}). Set a valid PROD_TEST_COOKIE.`);
    return 2;
  }
  console.log(`authenticated as: ${sd.user?.email ?? sd.user?.id ?? 'unknown'}\n`);

  const glmRefs = new Set(await Promise.all(GLM_TEXT_WORKER_IDS.map((id) => opaqueWorkerRef(id))));
  const geminiWriterRef = await opaqueWorkerRef(GEMINI_WRITER_ID);

  // --- Stage A ---
  console.log('── Stage A: Grill → Build Crew (prefer glm-4.7-flash) ──');
  const a = await stageABuildCrew(glmRefs, geminiWriterRef);
  if (a.ok) {
    console.log(`✅ build-crew ok session=${a.session_id} crew=${a.crew_id}`);
    console.log(
      `   steps: ${a.steps.map((s) => `${s.role_label ?? '?'}=${s.worker_ref}`).join(' | ')}`,
    );
  } else {
    console.log(`❌ Stage A FAIL: ${a.error}`);
    if (a.last_planner_kind) console.log(`   last planner kind: ${a.last_planner_kind}`);
    if (a.build_http != null) console.log(`   build HTTP: ${a.build_http}`);
    if (a.steps.length) {
      console.log(
        `   steps: ${a.steps.map((s) => `${s.role_label ?? '?'}=${s.worker_ref}`).join(' | ')}`,
      );
    }
    console.log(`   has_glm_text=${a.has_glm_text} has_gemini_writer=${a.has_gemini_writer}`);
  }

  // --- Optional D1 ---
  let d1: D1Check = { ok: true, skipped: true };
  if (WANT_D1) {
    console.log('\n── Stage D1: planner_attempts CF-first ──');
    d1 = stageD1Check();
    if (d1.ok) {
      console.log('✅ D1 CF-first primary success found in latest attempts');
    } else {
      console.log(`❌ D1 FAIL: ${d1.error}`);
    }
    if (d1.rows?.length) {
      console.log(JSON.stringify(d1.rows, null, 2));
    }
  }

  // --- Stage B ---
  let b: { ok: boolean; exit_code: number; error?: string } = { ok: true, exit_code: 0 };
  if (!SKIP_EXECUTE) {
    console.log('\n── Stage B: Execute official crew (succeeded + artifact) ──');
    b = stageBExecute();
    if (b.ok) {
      console.log('✅ Stage B smoke passed');
    } else if (b.exit_code === 2) {
      return 2;
    } else {
      console.log(`❌ Stage B FAIL: ${b.error}`);
    }
  } else {
    console.log('\n── Stage B: skipped (--skip-execute) ──');
  }

  const report = {
    generated_at: new Date().toISOString(),
    api: API,
    stage_a: a,
    stage_d1: d1,
    stage_b: SKIP_EXECUTE ? { skipped: true } : b,
    overall_ok: a.ok && d1.ok && b.ok,
  };
  const reportPath = join(OUT_DIR, `post-prod-${Date.now()}.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n=== post-production ${report.overall_ok ? 'PASS' : 'FAIL'} ===`);
  console.log(`report: ${reportPath}`);
  return report.overall_ok ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error('fatal:', e instanceof Error ? e.message : e);
    process.exit(1);
  });
