#!/usr/bin/env npx tsx
/**
 * Geo-enforce production smoke: verify an asia_primary chat build-crew does NOT
 * pick a geo-denied (Gemini) worker — it must resolve to the asia-safe DeepSeek
 * text worker (DeepSeek V4 Flash 0731).
 *
 * Purpose: regression guard for GEO_ROUTING_MODE=enforce. Reproduces the exact
 * flow Bernard hit on chat_1780273b426847f3 (electromagnetism → PDF crew) and
 * asserts the writer step is NOT `writer.mid.gemini-3.5-flash-lite`.
 *
 * How it maps to the bug:
 *   - shadow mode (old prod): asia_primary allowlist still contained Gemini →
 *     plan used wkr_8020a3ff980a1c4a249368a3 (writer.mid.gemini-3.5-flash-lite).
 *   - enforce mode (target): planner filters Gemini out → writer resolves to
 *     wkr_485724b79377678242aca79c (writer.mid.deepseek-v4-flash, DeepSeek
 *     V4 Flash 0731 via OpenRouter).
 *
 * Caveat: `request.cf.country` drives the market tier server-side. If this smoke
 * runs from a US/other_known egress, Gemini is legitimately allowed and the
 * "no Gemini" assertion is wrong — pass `--expect=other_known` to assert the
 * opposite (US still keeps Gemini). Default `--expect=asia` asserts Gemini ABSENT.
 *
 * Auth: production `btai_session` cookie from PROD_TEST_COOKIE (env or .env).
 * Real LLM planner turns only — does NOT execute the crew (no credits spent on
 * AI generation; only the Planner draft turn, which is platform-billed).
 *
 * Usage:
 *   PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/geo-enforce-smoke.mts
 *   npx tsx scripts/geo-enforce-smoke.mts --expect=asia|other_known
 */
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.PROD_API_BASE ?? 'https://api.btai.work/v1';
const OUT_DIR = join(root, '.scratch/geo-smoke');

const GEMINI_WRITER = 'wkr_8020a3ff980a1c4a249368a3'; // writer.mid.gemini-3.5-flash-lite
const DEEPSEEK_WRITER = 'wkr_485724b79377678242aca79c'; // writer.mid.deepseek-v4-flash

const expectRaw = process.argv.find((a) => a.startsWith('--expect='))?.split('=')[1] ?? 'asia';

function expect(): string {
  if (expectRaw === 'other_known') return 'other_known';
  return 'asia';
}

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

const COOKIE_RAW = loadCookie();
function cookieToken(raw: string): string {
  const m = /(?:^|;)\s*btai_session=([^;]+)/.exec(raw);
  return m ? m[1] : raw;
}
const COOKIE = `btai_session=${cookieToken(COOKIE_RAW)}`;
const HEADERS = {
  Cookie: COOKIE,
  'Content-Type': 'application/json',
  // Browser-ish UA to dodge Cloudflare 1010 on some endpoints.
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) geo-enforce-smoke',
};

async function req<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...HEADERS, ...(init?.headers ?? {}) } });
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
  // Reproduce the reported bug's crew shape: prefer the PDF deliverable so the
  // plan includes a WRITER step (the Gemini risk), not just a researcher.
  if (r.brief_field === 'deliverable') {
    const pdf = options.find((o: any) => /pdf/i.test(o.id) || /pdf/i.test(o.label ?? ''));
    if (pdf) return pdf.label ?? pdf.id ?? null;
  }
  const rec = options.find((o: any) => o.id === r.recommended_choice_id) ?? options[0];
  return rec?.label ?? rec?.id ?? null;
}

async function main(): Promise<number> {
  mkdirSync(OUT_DIR, { recursive: true });
  const ts = Date.now();
  const log: string[] = [];
  const note = (m: string) => log.push(m);

  // 1. Create session with first user message (same scenario as the reported bug).
  const initial = 'research how electromagnetism works';
  const create = await req<any>('/chats', {
    method: 'POST',
    body: JSON.stringify({ message: initial, title: 'geo-enforce-smoke' }),
  });
  if (create.status !== 201) {
    console.error('FAIL: create session', create.status, JSON.stringify(create.body));
    return 1;
  }
  const created = ((create.body as any)?.data ?? create.body) as any;
  const sessionId = created?.session?.id ?? created?.id;
  note(`session ${sessionId} created (status ${create.status})`);
  if (!sessionId) {
    console.error('FAIL: no session id in create response', JSON.stringify(create.body));
    return 1;
  }

  // 2. Drive the clarify loop: read latest assistant planner_result, answer with
  //    the recommended option until brief is confirmed or no more clarifying asks.
  let briefReady = false;
  for (let turn = 0; turn < 8; turn++) {
    const m = await req<any>(`/chats/${sessionId}/messages`);
    const md = (m.body as any)?.data ?? m.body;
    const msgs = md?.messages ?? [];
    const last = [...msgs].reverse().find((x: any) => x.role === 'assistant');
    const pr = last?.planner_result ?? last?.plannerResult ?? last?.planner_result_json;
    const parsed = typeof pr === 'string' ? JSON.parse(pr) : pr;
    note(`turn ${turn}: assistant kind=${parsed?.kind} build_crew_cta=${!!parsed?.build_crew_cta}`);

    if (parsed?.build_crew_cta) { briefReady = true; note('brief ready (build_crew_cta)'); break; }
    const choice = pickChoice(parsed);
    if (!choice) { note('no clarify choice; stopping loop'); break; }
    const p = await req<any>(`/chats/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: choice }),
    });
    note(`turn ${turn}: answered "${choice}" (status ${p.status})`);
  }

  // 3. Build the crew (B-draft one-click).
  const build = await req<any>(`/chats/${sessionId}/actions/build-crew`, {
    method: 'POST',
    body: JSON.stringify({}),
    headers: { 'Idempotency-Key': `geo-smoke-${ts}` },
  });
  note(`build-crew status ${build.status}`);
  const bd = (build.body as any)?.data ?? build.body;
  const crew = bd?.crew;
  const steps = crew?.steps ?? [];
  if (!steps.length) {
    console.error('FAIL: no crew steps in build-crew response', build.status, JSON.stringify(build.body));
    return 1;
  }

  // 4. Assert geo policy on the plan.
  const refs = steps.map((s: any) => s.worker_ref);
  const labels = steps.map((s: any) => s.role_label ?? '');
  const hasGemini = refs.includes(GEMINI_WRITER);
  const hasDeepseekWriter = refs.includes(DEEPSEEK_WRITER);

  note(`crew steps: ${refs.map((r: string, i: number) => `${labels[i]}=${r}`).join(' | ')}`);
  note(`expect market=${expect()} | hasGemini=${hasGemini} | hasDeepseekWriter=${hasDeepseekWriter}`);

  let ok: boolean;
  if (expect() === 'asia') {
    ok = !hasGemini; // Asia/unknown must NOT include Gemini
  } else {
    ok = hasGemini; // US/other_known must keep Gemini
  }

  const report = {
    ts: new Date().toISOString(),
    expect: expect(),
    sessionId,
    hasGemini,
    hasDeepseekWriter,
    steps: steps.map((s: any) => ({ role_label: s.role_label, worker_ref: s.worker_ref })),
    ok,
    log,
  };
  writeFileSync(join(OUT_DIR, `geo-enforce-${ts}.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok, expect: expect(), hasGemini, hasDeepseekWriter, steps: report.steps }, null, 2));

  return ok ? 0 : 1;
}

main().then((code) => process.exit(code));
