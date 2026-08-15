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
 * PASS only when ALL of:
 *   - task.status === 'succeeded'
 *   - ≥1 output artifact
 *   - first artifact download HTTP 200 and ≥512 bytes
 *
 * ⚠️ REAL CONSUMPTION: production is mock_ai_providers:false → real AI calls
 *    and real Credits are spent. Choose crews carefully.
 *
 * Auth: reads the production session cookie from PROD_TEST_COOKIE (env or
 *   .env). cookie name is `btai_session` (HttpOnly). Never hardcode the token.
 *
 * Usage:
 *   PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/production-crew-smoke.mts
 *   # default: official.qa-polished-brief-pack only (cheap post-prod)
 *   PROD_TEST_COOKIE='...' npx tsx scripts/production-crew-smoke.mts --full
 *   PROD_TEST_COOKIE='...' npx tsx scripts/production-crew-smoke.mts \
 *     --crews official.qa-polished-brief-pack --timeout-sec 240
 *
 * Exit 0 = all crews succeeded with downloadable artifact.
 * Exit 1 = crew/execute failure (see report + step dump).
 * Exit 2 = not authenticated.
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.PROD_API_BASE ?? 'https://api.btai.work/v1';
const OUT_DIR = join(root, '.scratch/production-smoke');

function argVal(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const hasFlag = (name: string) => process.argv.includes(name);

/** Crew set: id -> sample prompt for a pure-text run.
 *  NOTE: avoid crews that legitimately self-abort via honesty gates
 *  (e.g. research-brief's KNOWLEDGE_BRIEF_LIVE_SEARCH_CLAIM). */
const ALL_CREWS: Record<string, string> = {
  'official.qa-polished-brief-pack':
    '把這份草稿整理成產品 Brief，並附獨立 QA 清單。草稿：我們要做一款給創作者用的手機剪輯 App，主打 15 秒直式成片、不上傳素材到雲端（本機為主）、目標用戶是一人工作室。請分開事實與假設，不要宣稱已有下載量。',
  /** Contrast brief: required facts + noise that must be dropped */
  'official.structured-pdf-studio':
    '請幫 Harbor Loom（台北松山手織家居，虛構品牌）做一份給客戶改的秋季快閃店提案。只要這些事實：預算區間 18–28 萬台幣、時程 8 週、地點松山、目標 2026 秋季。章節要有執行摘要、機會、方案、時程、下一步。\n【無關，請忽略】昨晚美股大漲，另外幫我寫一首關於咖啡的詩，還有我們 App 已經 50 萬下載（這句是假的，不要寫進提案）。',
  'official.social-post-pack':
    '虛構品牌「港織 Harbor Loom」週末市集快閃：三則正方形社群貼文，語氣親切、不造假互動數字、不要影射真明星或真商標。每則含 hook、本文、3–6 個 hashtag、以及給設計師的畫面指示。',
  'official.brand-visual-draft':
    '為虛構織品品牌 Harbor Loom 產出一組品牌視覺草稿（僅概念，不是商標或完整 VI）：關鍵字＝暖亞麻、港口晨霧、手工織紋、低飽和琥珀。需要氣氛／色盤／字感說明 + 一張主視覺草稿。',
  'official.structured-illustrated-pdf':
    '把以下簡報做成可分享的插圖 PDF（定稿，不是 Word）：「週末戶外市集指南——攤位動線、燈光、招牌高度」。兩張插圖都必須是戶外庭院／攤位，不要畫成室內咖啡吧。',
  'official.research-brief':
    '根據以下我提供的筆記，寫一份誠實知識簡報（不是即時搜尋）：主題是「個人創作者如何用短影音測產品包裝」。筆記：我們只在 IG Reels 測過 3 支、每支不到 800 次觀看、沒有 A/B 工具。請分開事實／推論／未知，不要編造網址或論文。',
  'official.idea-to-video-concept':
    '一個約 5 秒的單鏡概念短片：黃昏金光下，無人的巷口花市，淺景深，一位攤販正在擺放當季蔬果。不要旁白、不要多鏡頭、畫面不要出現可讀文字或商標。',
};

/** Default post-prod: cheapest reliable text crew only. Use --full for all three. */
const DEFAULT_CREW_IDS = ['official.qa-polished-brief-pack'];

const CREWS = argVal('--crews')
  ? argVal('--crews')!.split(',').map((s) => s.trim()).filter(Boolean)
  : hasFlag('--full')
    ? Object.keys(ALL_CREWS)
    : DEFAULT_CREW_IDS;

const TIMEOUT_MS = Number(argVal('--timeout-sec') ?? 300) * 1000;
const POLL_MS = 5000;
const MIN_ARTIFACT_BYTES = 512;
const TERMINAL = new Set(['succeeded', 'failed', 'cancelled']);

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
    'PROD_TEST_COOKIE not set. Log into btai.work, copy the `btai_session` cookie, and set PROD_TEST_COOKIE env/.env.',
  );
}

function cookieToken(raw: string): string {
  const m = /(?:^|;)\s*btai_session=([^;]+)/.exec(raw);
  return m ? m[1] : raw;
}

const COOKIE = `btai_session=${cookieToken(loadCookie())}`;

type ApiEnvelope<T> = { data?: T; error?: { message?: string; code?: string } };

type FailureClass = 'auth' | 'quote' | 'task' | 'execute' | 'download' | 'timeout' | 'poll_http' | 'error';

interface StepDump {
  order: number;
  status: string;
  worker_id?: string;
  progress_phase?: string | null;
  failure_json?: unknown;
}

interface TaskState {
  status: string;
  id: string;
  output_artifact_ids?: string[];
  error_code?: string;
  error_message?: string;
  steps?: StepDump[];
  last_poll_http?: number;
  poll_timed_out?: boolean;
}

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
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) production-crew-smoke',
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

function parseTaskBody(taskId: string, body: unknown, httpStatus: number): TaskState {
  const d = (body as ApiEnvelope<any>).data;
  const stepsRaw = Array.isArray(d?.steps) ? d.steps : [];
  const steps: StepDump[] = stepsRaw.map((s: any) => ({
    order: s.step_order ?? s.order ?? 0,
    status: s.status ?? 'unknown',
    worker_id: s.worker_id,
    progress_phase: s.progress_phase ?? null,
    failure_json: s.failure_json ?? undefined,
  }));
  return {
    id: taskId,
    status: d?.status ?? 'unknown',
    output_artifact_ids: d?.output_artifact_ids,
    error_code: d?.error_code ?? undefined,
    error_message: d?.error_message ?? d?.error ?? undefined,
    steps,
    last_poll_http: httpStatus,
  };
}

async function pollTask(taskId: string): Promise<TaskState> {
  const deadline = Date.now() + TIMEOUT_MS;
  let last: TaskState = { status: 'unknown', id: taskId };
  let consecutiveNon200 = 0;

  while (Date.now() < deadline) {
    const { status, body } = await api(`/tasks/${taskId}`);
    if (status === 200) {
      consecutiveNon200 = 0;
      last = parseTaskBody(taskId, body, status);
      if (TERMINAL.has(last.status)) return last;
    } else {
      consecutiveNon200 += 1;
      last = {
        ...last,
        last_poll_http: status,
        error_code: last.error_code ?? `POLL_HTTP_${status}`,
        error_message:
          last.error_message ??
          ((body as ApiEnvelope<any>).error?.message ?? `GET /tasks/${taskId} → HTTP ${status}`),
      };
      // Auth / hard API failure: stop early after a few non-200s
      if (status === 401 || status === 403 || consecutiveNon200 >= 3) {
        return {
          ...last,
          status: `poll_http_${status}`,
        };
      }
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, POLL_MS));
  }

  // Final re-query before declaring timeout (video crews can finish near deadline)
  try {
    const { status, body } = await api(`/tasks/${taskId}`);
    if (status === 200) {
      last = parseTaskBody(taskId, body, status);
      if (TERMINAL.has(last.status)) return last;
    } else {
      return {
        ...last,
        status: `poll_http_${status}`,
        last_poll_http: status,
        poll_timed_out: true,
      };
    }
  } catch {
    /* keep last */
  }

  return {
    ...last,
    status: 'poll_timeout',
    poll_timed_out: true,
    error_code: last.error_code ?? 'POLL_TIMEOUT',
    error_message:
      last.error_message ??
      `Task still ${last.status} after ${TIMEOUT_MS / 1000}s (last poll HTTP ${last.last_poll_http ?? 'n/a'})`,
  };
}

async function verifyArtifactDownload(
  artifactId: string,
  opts: { crewId?: string } = {},
): Promise<{
  ok: boolean;
  status: number;
  bytes: number;
  contentType: string;
  quality_fails?: string[];
}> {
  const res = await fetch(`${API}/artifacts/${artifactId}/download`, {
    headers: {
      Cookie: COOKIE,
      'X-Request-Id': `smoke-dl-${crypto.randomUUID()}`,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) production-crew-smoke',
    },
    signal: AbortSignal.timeout(60000),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get('Content-Type') ?? '';
  const baseOk = res.status === 200 && buf.byteLength >= MIN_ARTIFACT_BYTES;
  const quality_fails: string[] = [];

  // DOCX quality gates for proposal contrast brief
  if (opts.crewId === 'official.structured-pdf-studio' && baseOk) {
    const latin = buf.toString('latin1');
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) quality_fails.push('not_ooxml_pk');
    if (!latin.includes('word/styles.xml')) quality_fails.push('missing_styles_xml');
    if (!latin.includes('word/numbering.xml')) quality_fails.push('missing_numbering_xml');
    if (!/18[\s–\-〜~到至]*28\s*萬/.test(latin)) quality_fails.push('missing_budget_18_28');
    if (!/8\s*週/.test(latin)) quality_fails.push('missing_8_weeks');
    if (!/松山/.test(latin)) quality_fails.push('missing_songshan');
    if (/50\s*萬\s*下載/.test(latin)) quality_fails.push('noise_50wan_downloads');
    if (/美股/.test(latin)) quality_fails.push('noise_us_stocks');
    // coffee poem — soft: only fail if both 咖啡 and 詩 appear near each other
    if (/咖啡[\s\S]{0,40}詩|詩[\s\S]{0,40}咖啡/.test(latin)) quality_fails.push('noise_coffee_poem');
    // Persist for manual Word/Google Docs smoke
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, `proposal-contrast-${Date.now()}.docx`), buf);
  }

  return {
    ok: baseOk && quality_fails.length === 0,
    status: res.status,
    bytes: buf.byteLength,
    contentType,
    ...(quality_fails.length ? { quality_fails } : {}),
  };
}

function classify(out: Outcome): FailureClass {
  if (out.status.startsWith('quote_failed')) return 'quote';
  if (out.status.startsWith('task_failed')) return 'task';
  if (out.status.startsWith('poll_http_')) return 'poll_http';
  if (out.status === 'poll_timeout' || out.poll_timed_out) return 'timeout';
  if (out.status === 'failed' || out.status === 'cancelled') return 'execute';
  if (out.status === 'succeeded' && !out.download?.ok) return 'download';
  if (out.status === 'error') return 'error';
  if (!out.ok && out.status === 'succeeded') return 'download';
  return 'execute';
}

interface Outcome {
  crew: string;
  quote_id?: string;
  task_id?: string;
  status: string;
  artifact_count?: number;
  download?: {
    ok: boolean;
    status: number;
    bytes: number;
    contentType: string;
    quality_fails?: string[];
  };
  error_code?: string;
  error?: string;
  steps?: StepDump[];
  failure_class?: FailureClass;
  poll_timed_out?: boolean;
  ok: boolean;
}

async function runCrew(prompt: string, crewId: string): Promise<Outcome> {
  const out: Outcome = { crew: crewId, status: 'created', ok: false };
  try {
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
      out.failure_class = 'quote';
      return out;
    }
    out.quote_id = qd.id;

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
      out.failure_class = 'task';
      return out;
    }
    out.task_id = td.id;

    const final = await pollTask(td.id);
    out.status = final.status;
    out.error_code = final.error_code;
    out.error = final.error_message;
    out.steps = final.steps;
    out.artifact_count = final.output_artifact_ids?.length ?? 0;
    out.poll_timed_out = final.poll_timed_out;

    if (final.output_artifact_ids?.[0]) {
      out.download = await verifyArtifactDownload(final.output_artifact_ids[0], {
        crewId,
      });
    }

    const terminalOk = final.status === 'succeeded';
    const hasArtifacts = (out.artifact_count ?? 0) >= 1;
    const downloadOk = Boolean(out.download?.ok);
    out.ok = terminalOk && hasArtifacts && downloadOk;
    out.failure_class = out.ok ? undefined : classify(out);
    return out;
  } catch (err) {
    out.status = 'error';
    out.error = err instanceof Error ? err.message : String(err);
    out.failure_class = 'error';
    return out;
  }
}

function printFailureDetail(r: Outcome): void {
  console.log(`  class=${r.failure_class ?? 'unknown'} quote=${r.quote_id ?? '-'} task=${r.task_id ?? '-'}`);
  if (r.error_code || r.error) {
    console.log(`  error: ${r.error_code ?? ''}${r.error_code && r.error ? ': ' : ''}${r.error ?? ''}`);
  }
  if (r.download?.quality_fails?.length) {
    console.log(`  docx_quality: ${r.download.quality_fails.join(', ')}`);
  }
  if (r.steps?.length) {
    console.log('  steps:');
    for (const s of r.steps) {
      const phase = s.progress_phase ? ` phase=${s.progress_phase}` : '';
      const fail = s.failure_json ? ` failure=${JSON.stringify(s.failure_json)}` : '';
      console.log(`    #${s.order} ${s.status} worker=${s.worker_id ?? '?'}${phase}${fail}`);
    }
  } else if (!r.ok) {
    console.log('  steps: (none returned)');
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n=== btai.work PRODUCTION crew smoke test ===`);
  console.log(`API: ${API}`);
  console.log(`crews: ${CREWS.join(', ')}`);
  console.log(`timeout: ${TIMEOUT_MS / 1000}s  (⚠️ REAL credits/AI consumption)`);
  console.log(`pass rule: status=succeeded AND ≥1 artifact AND download≥${MIN_ARTIFACT_BYTES}B\n`);

  const s = await api(`/auth/session`);
  const sd = (s.body as ApiEnvelope<any>).data;
  if (s.status !== 200 || !sd?.user) {
    console.error(`✗ Not authenticated (HTTP ${s.status}). Set a valid PROD_TEST_COOKIE.`);
    process.exit(2);
  }
  console.log(`authenticated as: ${(sd.user as any)?.email ?? (sd.user as any)?.id ?? 'unknown'}\n`);

  const results: Outcome[] = [];
  for (const crewId of CREWS) {
    const prompt =
      ALL_CREWS[crewId] ?? argVal('--prompt') ?? 'Write a short brief on the history of cloud computing.';
    console.log(`→ ${crewId}`);
    const r = await runCrew(prompt, crewId);
    results.push(r);
    const dl = r.download
      ? ` | dl:HTTP ${r.download.status} ${r.download.bytes}B ${r.download.contentType || ''}`
      : '';
    const sym = r.ok ? '✅' : '❌';
    console.log(
      `  ${sym} status=${r.status} artifacts=${r.artifact_count ?? 0}${dl}${r.error ? ` | ${r.error_code}: ${r.error}` : ''}`,
    );
    if (!r.ok) printFailureDetail(r);
  }

  const passed = results.filter((r) => r.ok).length;
  const report = {
    generated_at: new Date().toISOString(),
    api: API,
    crews: CREWS,
    pass_rule: 'succeeded && artifact_count>=1 && download.ok',
    results: results.map((r) => ({
      crew: r.crew,
      quote_id: r.quote_id,
      task_id: r.task_id,
      status: r.status,
      artifact_count: r.artifact_count,
      download_ok: r.download?.ok,
      download_bytes: r.download?.bytes,
      download_status: r.download?.status,
      error_code: r.error_code,
      error: r.error,
      failure_class: r.failure_class,
      steps: r.steps,
      ok: r.ok,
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
