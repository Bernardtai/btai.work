#!/usr/bin/env npx tsx
/**
 * btai.work — Live Research→PDF E2E (dev), as bernardtai@gmail.com
 *
 * Validates the full production-equivalent pipeline:
 *   auth (dev test-session) → create Research→PDF My Crew
 *   (researcher → writer → document_assembler; Cloudflare Workers AI glm
 *    when quality holds — never geo-blocked Gemini)
 *   → quote → task → poll → download → verify a real %PDF with 繁中.
 *
 * Uses the same worker refs preferOfficialDefault picks for document text
 * (researcher.junior.glm-4.7-flash + writer.mid.glm-4.7-flash).
 *
 * Auth: dev-only /v1/auth/test-session with TEST_SESSION_SECRET from
 *   .dev.vars, email=bernardtai@gmail.com.
 *
 * Usage:
 *   npx tsx scripts/dev-research-pdf-e2e.mts
 *   DEV_API_BASE=http://localhost:8787/v1 npx tsx scripts/dev-research-pdf-e2e.mts
 *   npx tsx scripts/dev-research-pdf-e2e.mts --pdf .scratch/dev-research-pdf/research-pdf-1786797633130.pdf
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { emptyBrief } from '../worker/src/planner/session-brief.ts';
import {
  buildAssemblerStepContext,
  buildResearcherStepContext,
  buildWriterStepContext,
} from '../worker/src/planner/step-context.ts';
import {
  extractAssemblerPdfText,
  evaluateShortReportFloorFromPdf,
} from '../worker/src/planner/assembler-pdf-text.ts';
import { evaluateShortReportFloor, pdfPageCount } from '../worker/src/planner/document-report-floor.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.DEV_API_BASE ?? 'http://localhost:8787/v1';
const OUT_DIR = join(root, '.scratch/dev-research-pdf');
const TOPIC = 'btai.work 如何用研究員→文員→文件組裝員，把研究做成可讀的繁中 PDF';
const CYCLE1_WALL_MS = 91_164;
const CYCLE1_CAPTURED = 1682;

function ref(id: string): string {
  return (
    'wkr_' +
    createHash('sha256').update(`btai.work/public-worker/v1/${id}`).digest('hex').slice(0, 24)
  );
}

const RESEARCHER_ID = 'researcher.junior.glm-4.7-flash';
const WRITER_ID = 'writer.mid.glm-4.7-flash';
const ASSEMBLER_ID = 'document_assembler.utility.local';
const RESEARCHER = ref(RESEARCHER_ID);
const WRITER = ref(WRITER_ID);
const ASSEMBLER = ref(ASSEMBLER_ID);

async function api(
  path: string,
  cookie: string,
  opts: { method?: string; body?: unknown } = {},
): Promise<{ status: number; body: any; setCookie?: string }> {
  const res = await fetch(`${API}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      'Content-Type': 'application/json',
      'X-Request-Id': `devpdf-${crypto.randomUUID()}`,
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let body: any;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 300), non_json: true };
  }
  return { status: res.status, body, setCookie: res.headers.get('set-cookie') ?? undefined };
}

function argVal(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const COOKIE_PREFIX = 'btai_session=';

function mintCookie(): string {
  if (process.env.DEV_TEST_COOKIE?.trim()) {
    return COOKIE_PREFIX + process.env.DEV_TEST_COOKIE.trim();
  }
  const envPath = join(root, '.dev.vars');
  let secret = '';
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split('\n')) {
      const t = line.trim();
      if (t.startsWith('TEST_SESSION_SECRET=')) secret = t.slice('TEST_SESSION_SECRET='.length).trim();
    }
  }
  if (!secret) throw new Error('TEST_SESSION_SECRET missing in .dev.vars (dev-only).');
  return secret;
}

function stepMs(step: { started_at?: string | null; finished_at?: string | null }): number | null {
  if (!step.started_at || !step.finished_at) return null;
  const a = Date.parse(step.started_at);
  const b = Date.parse(step.finished_at);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, b - a);
}

function hasTraditionalChinese(text: string): boolean {
  if (!/[\u4e00-\u9fff]/.test(text)) return false;
  // Reject Simplified-only markers that should not appear in zh-TW research copy.
  if (/[简体范围撰写输出]/.test(text) && !/[範圍撰寫輸出繁體]/.test(text)) return false;
  return /[的是與為這研究文件組裝]/.test(text);
}

function probePdfFloor(buf: Buffer, label: string): {
  pages: number | null;
  floor: ReturnType<typeof evaluateShortReportFloorFromPdf>;
  extracted: string;
  traditionalOk: boolean;
} {
  const extracted = extractAssemblerPdfText(buf);
  const pages = pdfPageCount(buf);
  const floor = evaluateShortReportFloorFromPdf(buf);
  const traditionalOk = hasTraditionalChinese(extracted);
  console.log(
    `  short-report floor (${label}): ${floor.ok ? 'PASS' : 'FAIL'} title=${floor.hasTitle} toc=${floor.hasToc} abstract=${floor.hasAbstract} body=${floor.bodySectionCount} pages=${pages ?? '?'} extracted_cjk=${[...extracted].filter((c) => /[\u4e00-\u9fff]/.test(c)).length}`,
  );
  if (!floor.ok) {
    console.error(`✗ body is a stub / below short-report floor: ${floor.reasons.join('; ')}`);
  }
  if (!traditionalOk) {
    console.error('✗ ToUnicode extract has no 繁中 (raw PDF bytes are not a substitute)');
  }
  return { pages, floor, extracted, traditionalOk };
}

function runPdfOnly(pdfPath: string): void {
  if (!existsSync(pdfPath)) {
    console.error(`✗ --pdf not found: ${pdfPath}`);
    process.exit(2);
  }
  const buf = readFileSync(pdfPath);
  const header = buf.subarray(0, 4).toString('latin1');
  console.log(`\n=== btai.work Research PDF floor probe (offline) ===`);
  console.log(`pdf: ${pdfPath} · ${buf.byteLength} bytes · header "${header}"`);
  if (header !== '%PDF' || buf.byteLength < 1000) {
    console.error('✗ not a %PDF');
    process.exit(1);
  }
  const { floor, traditionalOk } = probePdfFloor(buf, 'assembler-pdf');
  const ok = floor.ok && traditionalOk;
  console.log(`\n${ok ? '✅ PASS' : '❌ FAIL'} — assembler PDF floor (ToUnicode / Identity-H)`);
  if (!ok) process.exit(1);
}

async function main(): Promise<void> {
  const pdfOnly = argVal('--pdf');
  if (pdfOnly) {
    runPdfOnly(pdfOnly);
    return;
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const wallStart = Date.now();
  console.log(`\n=== btai.work LIVE Research→PDF E2E (dev, bernardtai@gmail.com) ===`);
  console.log(`API: ${API}`);
  console.log(`text workers: ${RESEARCHER_ID} → ${WRITER_ID} → ${ASSEMBLER_ID}\n`);

  let cookie: string;
  if (process.env.DEV_TEST_COOKIE?.trim()) {
    cookie = COOKIE_PREFIX + process.env.DEV_TEST_COOKIE.trim();
    console.log('→ using provided DEV_TEST_COOKIE');
  } else {
    const secret = mintCookie();
    const ts = await api(`/auth/test-session`, '', {
      method: 'POST',
      body: { secret, email: 'bernardtai@gmail.com', credits: 5000, locale: 'zh-TW' },
    });
    if (ts.status !== 200 || !ts.setCookie) {
      console.error(`✗ test-session failed (HTTP ${ts.status}): ${JSON.stringify(ts.body)}`);
      process.exit(2);
    }
    cookie = ts.setCookie.split(';')[0]!;
    console.log(`→ minted dev session for bernardtai@gmail.com`);
  }

  const s = await api(`/auth/session`, cookie);
  const sd = s.body?.data;
  if (s.status !== 200 || !sd?.user) {
    console.error(`✗ Not authenticated (HTTP ${s.status}).`);
    process.exit(2);
  }
  console.log(`authenticated as: ${sd.user.email} (${sd.user.id})\n`);

  const walletBefore = await api(`/wallet`, cookie);
  const creditsBefore = Number(walletBefore.body?.data?.available_credits ?? NaN);

  const brief = {
    ...emptyBrief(),
    content_topic: TOPIC,
    style_media: '正式研究報告',
    scale: '中（約 1500–2500 字）',
    deliverable: 'pdf',
    goals: { ...emptyBrief().goals, text: true, document: true, research: true },
  };
  const researcherCtx = buildResearcherStepContext(brief);
  const writerCtx = buildWriterStepContext(brief);
  const assemblerCtx = buildAssemblerStepContext({
    includeIllustrations: false,
    outputFormat: 'pdf',
    markdownArtifactId: 'step_2_output',
    locale: 'zh-TW',
  });

  const crewBody = {
    title: '研究 PDF · btai.work 研究流程',
    description: 'Auto e2e: researcher → writer → document assembler → PDF (Workers AI glm)',
    icon: '📄',
    visibility: 'private',
    steps: [
      {
        id: 's1',
        step_order: 1,
        worker_ref: RESEARCHER,
        role_label: '研究員',
        prompt: researcherCtx.prompt,
        reads: ['user_input'],
        writes: ['step_1_output'],
      },
      {
        id: 's2',
        step_order: 2,
        worker_ref: WRITER,
        role_label: '中級文員',
        prompt: writerCtx.prompt,
        reads: ['step_1_output'],
        writes: ['step_2_output'],
      },
      {
        id: 's3',
        step_order: 3,
        worker_ref: ASSEMBLER,
        role_label: '文件組裝員',
        prompt: assemblerCtx.prompt,
        reads: ['step_2_output'],
        writes: ['final_pdf'],
      },
    ],
  };
  const c = await api(`/my-crews`, cookie, { method: 'POST', body: crewBody });
  const crewId = c.body?.data?.id;
  if (c.status !== 201 || !crewId) {
    console.error(`✗ my-crews create failed (HTTP ${c.status}): ${JSON.stringify(c.body)}`);
    process.exit(1);
  }
  console.log(
    `→ crew created: ${crewId} (${crewBody.steps.length} steps, ${crewBody.steps.map((x) => x.role_label).join(' → ')})`,
  );

  const q = await api(`/quotes`, cookie, {
    method: 'POST',
    body: { source_type: 'crew', source_id: crewId, input: { text: TOPIC } },
  });
  const quoteId = q.body?.data?.id;
  const estimated = Number(q.body?.data?.estimated_credits ?? NaN);
  if (q.status !== 201 || !quoteId) {
    console.error(`✗ quote failed (HTTP ${q.status}): ${JSON.stringify(q.body)}`);
    console.error('  (note: quote may be region-denied if this crew references a geo-blocked worker)');
    process.exit(1);
  }
  console.log(
    `→ quote: ${quoteId} est=${Number.isFinite(estimated) ? estimated : '?'} credits${
      q.body?.data?.geo_remap_notice?.length ? ' [geo_remap_notice]' : ''
    }`,
  );

  const t = await api(`/tasks`, cookie, { method: 'POST', body: { quote_id: quoteId } });
  const taskId = t.body?.data?.id;
  if (t.status !== 201 || !taskId) {
    console.error(`✗ task create failed (HTTP ${t.status}): ${JSON.stringify(t.body)}`);
    process.exit(1);
  }
  console.log(`→ task: ${taskId}`);

  const timeoutMs = Number(argVal('--timeout-sec') ?? 420) * 1000;
  const deadline = Date.now() + timeoutMs;
  let task: any = { status: 'unknown' };
  while (Date.now() < deadline) {
    const r = await api(`/tasks/${taskId}`, cookie);
    const d = r.body?.data;
    task = {
      status: d?.status ?? 'unknown',
      output_artifact_ids: d?.output_artifact_ids ?? [],
      error_code: d?.error_code,
      error: d?.error ?? d?.error_message,
      steps: d?.steps ?? [],
    };
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) break;
    await new Promise((r2) => setTimeout(r2, 5000));
  }
  const wallMs = Date.now() - wallStart;
  console.log(`→ task terminal: ${task.status}`);

  if (task.status !== 'succeeded') {
    console.error(`✗ task did not succeed: ${task.status} ${task.error_code ?? ''} ${task.error ?? ''}`);
    process.exit(1);
  }

  for (const step of task.steps ?? []) {
    const ms = stepMs(step);
    console.log(
      `  step ${step.step_order} ${step.worker_id ?? '?'} ${step.status}${ms != null ? ` ${ms} ms` : ''}`,
    );
  }

  const artifactId = task.output_artifact_ids?.[0];
  if (!artifactId) {
    console.error('✗ no output artifact');
    process.exit(1);
  }

  const dl = await fetch(`${API}/artifacts/${artifactId}/download`, {
    headers: { Cookie: cookie },
    signal: AbortSignal.timeout(30000),
  });
  const buf = Buffer.from(await dl.arrayBuffer());
  const pdfPath = join(OUT_DIR, `research-pdf-${Date.now()}.pdf`);
  writeFileSync(pdfPath, buf);
  const header = buf.subarray(0, 4).toString('latin1');
  const contentType = dl.headers.get('Content-Type') ?? '';
  const isPdf = header === '%PDF' && buf.byteLength > 1000;
  console.log(`→ artifact ${artifactId}`);
  console.log(`  HTTP ${dl.status} · Content-Type: ${contentType} · ${buf.byteLength} bytes · header "${header}"`);
  console.log(`  saved: ${pdfPath}`);

  let traditionalOk = false;
  let writerMarkdown = '';
  for (const step of task.steps ?? []) {
    for (const id of step.artifact_ids ?? []) {
      const md = await fetch(`${API}/artifacts/${id}/download`, {
        headers: { Cookie: cookie },
        signal: AbortSignal.timeout(15000),
      });
      if (!md.ok) continue;
      const text = await md.text();
      if (hasTraditionalChinese(text)) traditionalOk = true;
      if (
        (step.step_order === 2 || /writer|文員/i.test(String(step.worker_id ?? step.role_label ?? ''))) &&
        !text.startsWith('%PDF') &&
        text.length > writerMarkdown.length
      ) {
        writerMarkdown = text;
      }
    }
  }
  if (!writerMarkdown) {
    for (const step of task.steps ?? []) {
      if (step.step_order !== 2) continue;
      for (const id of step.artifact_ids ?? []) {
        const md = await fetch(`${API}/artifacts/${id}/download`, {
          headers: { Cookie: cookie },
          signal: AbortSignal.timeout(15000),
        });
        if (!md.ok) continue;
        const text = await md.text();
        if (!text.startsWith('%PDF')) writerMarkdown = text;
      }
    }
  }

  const { floor, traditionalOk: pdfZh } = probePdfFloor(buf, 'assembler-pdf');
  traditionalOk = traditionalOk || pdfZh;
  if (writerMarkdown) {
    const writerFloor = evaluateShortReportFloor(writerMarkdown);
    console.log(
      `  writer markdown floor (info): ${writerFloor.ok ? 'PASS' : 'FAIL'} title=${writerFloor.hasTitle} toc=${writerFloor.hasToc} abstract=${writerFloor.hasAbstract} body=${writerFloor.bodySectionCount}`,
    );
  }

  const walletAfter = await api(`/wallet`, cookie);
  const creditsAfter = Number(walletAfter.body?.data?.available_credits ?? NaN);
  const captured =
    Number.isFinite(creditsBefore) && Number.isFinite(creditsAfter)
      ? Math.max(0, creditsBefore - creditsAfter)
      : NaN;

  const beatWall = wallMs < CYCLE1_WALL_MS;
  const beatCredits = Number.isFinite(captured) && captured < CYCLE1_CAPTURED;
  console.log(
    `\nmetrics: wall=${wallMs} ms (cycle1 ${CYCLE1_WALL_MS}) captured=${
      Number.isFinite(captured) ? captured : '?'
    } (cycle1 ${CYCLE1_CAPTURED}) est=${Number.isFinite(estimated) ? estimated : '?'} 繁中=${traditionalOk}`,
  );
  if (!beatWall && !beatCredits) {
    console.error('✗ did not beat cycle-1 wall or captured credits');
    process.exit(1);
  }

  const ok = dl.status === 200 && isPdf && traditionalOk && floor.ok;
  console.log(
    `\n${ok ? '✅ PASS' : '❌ FAIL'} — downloadable %PDF research document generated for bernardtai@gmail.com`,
  );
  if (!ok) process.exit(1);
  console.log(`MEDIA:${pdfPath}`);
}

main().catch((e) => {
  console.error('fatal:', e instanceof Error ? e.message : e);
  process.exit(1);
});
