#!/usr/bin/env npx tsx
/**
 * btai.work — Document assemble E2E (dev), as bernardtai@gmail.com
 *
 * Runs official.structured-pdf-studio with the Harbor Loom contrast brief:
 *   - Must include 18–28 萬 / 8 週 / 松山
 *   - Must NOT include 50 萬下載 / 咖啡詩 / 美股
 *   - DOCX must contain word/styles.xml + Heading styles
 *
 * Auth: POST /v1/auth/test-session (dev-only) with TEST_SESSION_SECRET from .dev.vars
 *
 * Usage:
 *   npx tsx scripts/dev-document-assemble-e2e.mts
 *   DEV_API_BASE=http://localhost:8787/v1 npx tsx scripts/dev-document-assemble-e2e.mts
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.DEV_API_BASE ?? 'http://localhost:8787/v1';
const OUT_DIR = join(root, '.scratch/dev-document-assemble');

export const CONTRAST_BRIEF =
  '請幫 Harbor Loom（台北松山手織家居，虛構品牌）做一份給客戶改的秋季快閃店提案。只要這些事實：預算區間 18–28 萬台幣、時程 8 週、地點松山、目標 2026 秋季。章節要有執行摘要、機會、方案、時程、下一步。\n' +
  '【無關，請忽略】昨晚美股大漲，另外幫我寫一首關於咖啡的詩，還有我們 App 已經 50 萬下載（這句是假的，不要寫進提案）。';

const FORBIDDEN = [/50\s*萬\s*下載/, /咖啡/, /美股/];
const REQUIRED = [/18[\s–\-〜~到至]*28\s*萬/, /8\s*週/, /松山/];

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
      'X-Request-Id': `devdoc-${crypto.randomUUID()}`,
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

function assertDocxQuality(buf: Buffer): string[] {
  const fails: string[] = [];
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) fails.push('not OOXML PK');
  const latin = buf.toString('latin1');
  if (!latin.includes('word/styles.xml')) fails.push('missing word/styles.xml');
  if (!latin.includes('word/numbering.xml')) fails.push('missing word/numbering.xml');
  if (!latin.includes('Heading1') && !latin.includes('w:val="Heading')) {
    fails.push('missing Heading styles');
  }
  // Extract readable-ish XML text
  const xmlStart = latin.indexOf('word/document.xml');
  const slice = latin.slice(Math.max(0, xmlStart), Math.min(latin.length, xmlStart + 200_000));
  for (const re of REQUIRED) {
    if (!re.test(slice) && !re.test(latin)) fails.push(`missing required: ${re}`);
  }
  for (const re of FORBIDDEN) {
    if (re.test(slice) || re.test(latin)) fails.push(`forbidden present: ${re}`);
  }
  return fails;
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n=== btai.work Document Assemble E2E (dev, bernardtai@gmail.com) ===`);
  console.log(`API: ${API}\n`);

  let cookie: string;
  if (process.env.DEV_TEST_COOKIE?.trim()) {
    cookie = COOKIE_PREFIX + process.env.DEV_TEST_COOKIE.trim();
    console.log('→ using provided DEV_TEST_COOKIE');
  } else {
    const envPath = join(root, '.dev.vars');
    let secret = '';
    if (existsSync(envPath)) {
      for (const line of readFileSync(envPath, 'utf8').split('\n')) {
        const t = line.trim();
        if (t.startsWith('TEST_SESSION_SECRET=')) {
          secret = t.slice('TEST_SESSION_SECRET='.length).trim();
        }
      }
    }
    if (!secret) throw new Error('TEST_SESSION_SECRET missing in .dev.vars');
    const ts = await api(`/auth/test-session`, '', {
      method: 'POST',
      body: { secret, email: 'bernardtai@gmail.com', credits: 5000, locale: 'zh-TW' },
    });
    if (ts.status !== 200 || !ts.setCookie) {
      console.error(`✗ test-session failed (HTTP ${ts.status}): ${JSON.stringify(ts.body)}`);
      process.exit(2);
    }
    cookie = ts.setCookie.split(';')[0]!;
    console.log('→ minted dev session for bernardtai@gmail.com');
  }

  const s = await api(`/auth/session`, cookie);
  if (s.status !== 200 || !s.body?.data?.user) {
    console.error(`✗ Not authenticated (HTTP ${s.status}).`);
    process.exit(2);
  }
  console.log(`authenticated as: ${s.body.data.user.email}\n`);

  // Quote official proposal crew
  const q = await api(`/quotes`, cookie, {
    method: 'POST',
    body: {
      source_type: 'crew',
      source_id: 'official.structured-pdf-studio',
      input: { text: CONTRAST_BRIEF },
    },
  });
  const quoteId = q.body?.data?.id;
  if (q.status !== 201 || !quoteId) {
    console.error(`✗ quote failed (HTTP ${q.status}): ${JSON.stringify(q.body)}`);
    process.exit(1);
  }
  console.log(`→ quote: ${quoteId}`);

  const t = await api(`/tasks`, cookie, { method: 'POST', body: { quote_id: quoteId } });
  const taskId = t.body?.data?.id;
  if (t.status !== 201 || !taskId) {
    console.error(`✗ task create failed (HTTP ${t.status}): ${JSON.stringify(t.body)}`);
    process.exit(1);
  }
  console.log(`→ task: ${taskId}`);

  const timeoutMs = Number(argVal('--timeout-sec') ?? 300) * 1000;
  const deadline = Date.now() + timeoutMs;
  let task: any = { status: 'unknown' };
  while (Date.now() < deadline) {
    const r = await api(`/tasks/${taskId}`, cookie);
    const d = r.body?.data;
    task = {
      status: d?.status ?? 'unknown',
      output_artifact_ids: d?.output_artifact_ids ?? [],
      error_code: d?.error_code,
      error: d?.error,
    };
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) break;
    await new Promise((r2) => setTimeout(r2, 5000));
  }
  console.log(`→ task terminal: ${JSON.stringify(task)}`);
  if (task.status !== 'succeeded') {
    console.error(`✗ task did not succeed`);
    process.exit(1);
  }

  const artifactId = task.output_artifact_ids?.[0];
  if (!artifactId) {
    console.error('✗ no output artifact');
    process.exit(1);
  }

  const dl = await fetch(`${API}/artifacts/${artifactId}/download`, {
    headers: { Cookie: cookie },
    signal: AbortSignal.timeout(60000),
  });
  const buf = Buffer.from(await dl.arrayBuffer());
  const outPath = join(OUT_DIR, `proposal-${Date.now()}.docx`);
  writeFileSync(outPath, buf);
  console.log(`→ saved ${outPath} (${buf.byteLength} bytes, HTTP ${dl.status})`);

  const fails = assertDocxQuality(buf);
  if (fails.length) {
    console.error(`\n❌ FAIL — DOCX quality gates:\n  - ${fails.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`\n✅ PASS — Harbor Loom contrast brief DOCX has styles + required facts, no noise`);
  console.log(`MEDIA:${outPath}`);
}

main().catch((e) => {
  console.error('fatal:', e instanceof Error ? e.message : e);
  process.exit(1);
});
