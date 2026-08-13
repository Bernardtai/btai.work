#!/usr/bin/env npx tsx
/**
 * btai.work — Live Research→PDF E2E (dev), as bernardtai@gmail.com
 *
 * Validates the full production-equivalent pipeline post geo-fix:
 *   auth (dev test-session) → create Research→PDF My Crew
 *   (researcher.research → writer → document_assembler, all Asia-safe
 *    DeepSeek/local — never geo-blocked Gemini)
 *   → quote → task → poll → download → verify a real %PDF with content.
 *
 * Uses the SAME worker refs the Assistant planner produces for a
 * "research → PDF" brief (verified: researcher.junior.deepseek-v4-flash
 * = wkr_c7769f8dd8a59e42d117df1e, document_assembler.utility.local =
 * wkr_147efcd3f4e43a5286268a7f — the exact refs in chat_60121d2af1914655).
 *
 * Auth: dev-only /v1/auth/test-session with TEST_SESSION_SECRET from
 *   .dev.vars, email=bernardtai@gmail.com. (Prod fails this endpoint
 *   closed — prod requires a real Google OAuth cookie via PROD_TEST_COOKIE.)
 *   Real OpenRouter + real PDF assembly (mock_ai_providers=false) — uses
 *   dev test credits, NOT real money.
 *
 * Usage:
 *   npx tsx scripts/dev-research-pdf-e2e.mts
 *   # optional:
 *   DEV_API_BASE=http://localhost:8787/v1 npx tsx scripts/dev-research-pdf-e2e.mts
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync, createWriteStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.DEV_API_BASE ?? 'http://localhost:8787/v1';
const OUT_DIR = join(root, '.scratch/dev-research-pdf');
const TOPIC =
  'How btai.work is a smart and simple way to create research in PDF: explain its ' +
  'agent-flow, the crew system (researcher → writer → document-assembler), and why it ' +
  'makes producing a structured research PDF easy.';

// --- opaque worker refs (SHA-256 of `btai.work/public-worker/v1/<id>`, 24 hex) ---
function ref(id: string): string {
  return 'wkr_' + createHash('sha256').update(`btai.work/public-worker/v1/${id}`).digest('hex').slice(0, 24);
}

const RESEARCHER = ref('researcher.junior.deepseek-v4-flash'); // 研究員 (DeepSeek, asia-safe)
const WRITER = ref('writer.mid.deepseek-v4-flash'); // 中級文員 (DeepSeek, asia-safe)
const ASSEMBLER = ref('document_assembler.utility.local'); // 文件組裝員 (local → PDF)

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
  // 1) explicit cookie (e.g. already logged in)
  if (process.env.DEV_TEST_COOKIE?.trim()) {
    return COOKIE_PREFIX + process.env.DEV_TEST_COOKIE.trim();
  }
  // 2) mint via dev test-session for bernardtai@gmail.com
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

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n=== btai.work LIVE Research→PDF E2E (dev, bernardtai@gmail.com) ===`);
  console.log(`API: ${API}\n`);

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
    cookie = ts.setCookie.split(';')[0]!; // btai_session=...
    console.log(`→ minted dev session for bernardtai@gmail.com`);
  }

  const s = await api(`/auth/session`, cookie);
  const sd = s.body?.data;
  if (s.status !== 200 || !sd?.user) {
    console.error(`✗ Not authenticated (HTTP ${s.status}).`);
    process.exit(2);
  }
  console.log(`authenticated as: ${sd.user.email} (${sd.user.id})\n`);

  // --- 1. Create Research→PDF crew ---
  const crewBody = {
    title: '研究 PDF · how btai.work makes research PDFs simple',
    description: 'Auto e2e: researcher → writer → document assembler → PDF',
    icon: '📄',
    visibility: 'private',
    steps: [
      {
        id: 's1',
        step_order: 1,
        worker_ref: RESEARCHER,
        role_label: '研究員',
        prompt: `研究范围：${TOPIC}\n证据与篇幅：短（4–6 頁，約 1500–2500 字）\n输出 Markdown 或 JSON 简报，供后续撰写使用。`,
        reads: ['user_input'],
        writes: ['step_1_output'],
      },
      {
        id: 's2',
        step_order: 2,
        worker_ref: WRITER,
        role_label: '中級文員',
        prompt: `撰写结构化 Markdown 正文（含目录/章节）。主题：${TOPIC} 语言：zh-TW 风格：Formal research paper 篇幅：短（4–6 頁，約 1500–2500 字）`,
        reads: ['step_1_output'],
        writes: ['step_2_output'],
      },
      {
        id: 's3',
        step_order: 3,
        worker_ref: ASSEMBLER,
        role_label: '文件組裝員',
        prompt: '将上游 Markdown 定稿确定性组装为格式化 PDF（结构化输出；不改写内容）。',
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
  console.log(`→ crew created: ${crewId} (${crewBody.steps.length} steps, ${crewBody.steps.map((x) => x.role_label).join(' → ')})`);

  // --- 2. Quote ---
  const q = await api(`/quotes`, cookie, {
    method: 'POST',
    body: { source_type: 'crew', source_id: crewId, input: { text: TOPIC } },
  });
  const quoteId = q.body?.data?.id;
  if (q.status !== 201 || !quoteId) {
    console.error(`✗ quote failed (HTTP ${q.status}): ${JSON.stringify(q.body)}`);
    console.error('  (note: quote may be region-denied if this crew references a geo-blocked worker)');
    process.exit(1);
  }
  console.log(`→ quote: ${quoteId}${q.body?.data?.geo_remap_notice?.length ? ' [geo_remap_notice]' : ''}`);

  // --- 3. Task ---
  const t = await api(`/tasks`, cookie, { method: 'POST', body: { quote_id: quoteId } });
  const taskId = t.body?.data?.id;
  if (t.status !== 201 || !taskId) {
    console.error(`✗ task create failed (HTTP ${t.status}): ${JSON.stringify(t.body)}`);
    process.exit(1);
  }
  console.log(`→ task: ${taskId}`);

  // --- 4. Poll to terminal ---
  const timeoutMs = Number(argVal('--timeout-sec') ?? 420) * 1000;
  const deadline = Date.now() + timeoutMs;
  let task: any = { status: 'unknown' };
  while (Date.now() < deadline) {
    const r = await api(`/tasks/${taskId}`, cookie);
    const d = r.body?.data;
    task = { status: d?.status ?? 'unknown', output_artifact_ids: d?.output_artifact_ids ?? [], error_code: d?.error_code, error: d?.error };
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) break;
    await new Promise((r2) => setTimeout(r2, 5000));
  }
  console.log(`→ task terminal: ${JSON.stringify(task)}`);

  if (task.status !== 'succeeded') {
    console.error(`✗ task did not succeed: ${task.status} ${task.error_code ?? ''} ${task.error ?? ''}`);
    process.exit(1);
  }

  const artifactId = task.output_artifact_ids?.[0];
  if (!artifactId) {
    console.error('✗ no output artifact');
    process.exit(1);
  }

  // --- 5. Download + verify PDF ---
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

  const ok = dl.status === 200 && isPdf;
  console.log(`\n${ok ? '✅ PASS' : '❌ FAIL'} — downloadable %PDF research document generated for bernardtai@gmail.com`);
  if (!ok) process.exit(1);
  console.log(`MEDIA:${pdfPath}`);
}

main().catch((e) => {
  console.error('fatal:', e instanceof Error ? e.message : e);
  process.exit(1);
});
