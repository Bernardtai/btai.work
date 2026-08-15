#!/usr/bin/env npx tsx
/**
 * Assistant path e2e: zh-TW research PDF **with images**.
 *
 * Grill (server slots + glm phrasing) → POST build-crew → quote → task →
 * download. Same HTTP surface as the Assistant (not a hardcoded My Crew).
 *
 * Usage:
 *   npx tsx scripts/grill-crew-illustrated-pdf-e2e.mts
 *   DEV_API_BASE=http://localhost:8787/v1 npx tsx scripts/grill-crew-illustrated-pdf-e2e.mts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allGatesPass, validatePdfSemantics } from '../worker/src/catalog/semantic-quality-gates.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.DEV_API_BASE ?? 'http://localhost:8787/v1';
const ARTIFACT_DIR = join(root, 'docs/research/cloudagent/artifacts');
const REPORT_JSON = resolve(root, 'docs/research/cloudagent/grill-crew-illustrated-pdf-e2e.json');
const REPORT_MD = resolve(root, 'docs/research/cloudagent/grill-crew-illustrated-pdf-e2e.md');

const LOCALE = 'zh-TW';
const USER_TEXT = '幫我做研究並做成 PDF';
const TOPIC = '台北電動車公共充電站布局與使用體驗（2024–2026）';
const COOKIE_PREFIX = 'btai_session=';

const REQUIRED_GRILL_FIELDS = [
  'research_kind',
  'content_topic',
  'style_media_illustration',
  'style_media_visual',
  'scale',
] as const;

type PlannerResult = {
  kind?: string;
  question?: string;
  questions?: string[];
  recommendation?: string;
  recommended_choice_id?: string;
  options?: Array<{ id: string; label: string; recommended?: boolean }>;
  brief_field?: string;
  build_crew_cta?: boolean;
  message?: string;
  brief?: Record<string, unknown>;
};

type GrillTurn = {
  turn: number;
  ms: number;
  brief_field: string | null;
  question: string;
  options: Array<{ id: string; label: string }>;
  reply: string;
  choice_id: string | null;
  planner_kind: string;
  build_crew_cta: boolean;
};

type TimingRow = { phase: string; ms: number; note?: string };

type QualityItem = { id: string; pass: boolean; detail: string };

function argVal(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function nowMs(): number {
  return Date.now();
}

function elapsed(start: number): number {
  return Date.now() - start;
}

function isoDeltaMs(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const a = Date.parse(start);
  const b = Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, b - a);
}

function loadTestSecret(): string {
  const envPath = join(root, '.dev.vars');
  if (!existsSync(envPath)) throw new Error('TEST_SESSION_SECRET missing (.dev.vars)');
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim();
    if (t.startsWith('TEST_SESSION_SECRET=')) {
      return t.slice('TEST_SESSION_SECRET='.length).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  throw new Error('TEST_SESSION_SECRET missing in .dev.vars');
}

async function api(
  path: string,
  cookie: string,
  opts: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<{ status: number; body: any; setCookie?: string; raw?: string }> {
  const res = await fetch(`${API}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      'Content-Type': 'application/json',
      'X-Request-Id': `illpdf-${crypto.randomUUID()}`,
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
  });
  const text = await res.text();
  let body: any;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 400), non_json: true };
  }
  return {
    status: res.status,
    body,
    setCookie: res.headers.get('set-cookie') ?? undefined,
    raw: text.slice(0, 400),
  };
}

function unwrap(body: any): any {
  return body?.data ?? body;
}

function plannerFromAssistant(msg: any): PlannerResult | null {
  const pr = msg?.planner_result ?? msg?.plannerResult;
  if (!pr) return null;
  if (typeof pr === 'string') {
    try {
      return JSON.parse(pr) as PlannerResult;
    } catch {
      return null;
    }
  }
  return pr as PlannerResult;
}

function lastAssistantPlanner(messages: any[]): PlannerResult | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'assistant') return plannerFromAssistant(messages[i]);
  }
  return null;
}

function classifyStyleTurn(pr: PlannerResult | null): 'illustration' | 'visual' | 'other' {
  const field = pr?.brief_field ?? '';
  const q = `${pr?.question ?? ''} ${(pr?.questions ?? []).join(' ')}`;
  const ids = (pr?.options ?? []).map((o) => o.id);
  if (field !== 'style_media') return 'other';
  if (ids.includes('illustrated') || ids.includes('text-only') || /需要插圖|插圖嗎|illustrations/i.test(q)) {
    return 'illustration';
  }
  if (
    ids.includes('clean') ||
    ids.includes('cinematic') ||
    ids.includes('illustration') ||
    /視覺風格|visual style|寫實|插畫/i.test(q)
  ) {
    return 'visual';
  }
  return 'other';
}

function decideReply(
  pr: PlannerResult | null,
  asked: Set<string>,
): { content: string; choice_id?: string; choice_label?: string } | 'cta' | 'stuck' {
  if (!pr) return 'stuck';
  if (pr.build_crew_cta) return 'cta';
  if (pr.kind !== 'need_clarification') {
    if (pr.kind === 'crew_plan' || pr.kind === 'ready') return 'cta';
    return 'stuck';
  }
  const field = pr.brief_field ?? '';
  const options = pr.options ?? [];
  const pick = (id: string) => {
    const opt = options.find((o) => o.id === id) ?? options[0];
    if (!opt) return 'stuck' as const;
    return { content: opt.label, choice_id: opt.id, choice_label: opt.label };
  };

  if (field === 'research_kind') return pick('market');
  if (field === 'content_topic') {
    return { content: TOPIC };
  }
  if (field === 'deliverable') return pick('pdf');
  if (field === 'scale') return pick('medium');
  if (field === 'style_media') {
    const kind = classifyStyleTurn(pr);
    if (kind === 'illustration') return pick('illustrated');
    if (kind === 'visual') return pick('illustration');
    if (options.some((o) => o.id === 'illustrated') && !asked.has('style_media_illustration')) {
      return pick('illustrated');
    }
    if (options.some((o) => o.id === 'illustration' || o.id === 'clean')) {
      return pick(options.some((o) => o.id === 'illustration') ? 'illustration' : 'clean');
    }
    return pick(options[0]?.id ?? '');
  }
  if (field === 'confirm') {
    // Must not confirm via chat — only POST build-crew CTA.
    return 'cta';
  }
  if (options.length) return pick(options[0]!.id);
  if (field === 'content_topic' || !asked.has('content_topic')) {
    return { content: TOPIC };
  }
  return 'stuck';
}

function extractPdfSignals(buf: Buffer): {
  header_ok: boolean;
  page_count: number;
  image_xobjects: number;
  text_sample: string;
  has_cjk: boolean;
  has_traditional: boolean;
  model_leaks: string[];
} {
  const header_ok = buf.subarray(0, 5).toString('utf8') === '%PDF-';
  const latin = buf.toString('latin1');
  const page_count = (latin.match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
  const image_xobjects = (latin.match(/\/Subtype\s*\/Image/g) ?? []).length;

  const chunks: string[] = [];
  const paren = /\((?:\\.|[^\\)]){2,200}\)/g;
  let m: RegExpExecArray | null;
  while ((m = paren.exec(latin))) {
    chunks.push(m[0].slice(1, -1).replace(/\\[nrt()\\]/g, ' '));
  }
  // UTF-16BE string literals often start with \xfe\xff
  const utf16: string[] = [];
  for (let i = 0; i < buf.length - 3; i++) {
    if (buf[i] === 0xfe && buf[i + 1] === 0xff) {
      const end = Math.min(buf.length, i + 400);
      const slice = buf.subarray(i + 2, end);
      const swapped = Buffer.alloc(slice.length - (slice.length % 2));
      for (let j = 0; j + 1 < swapped.length; j += 2) {
        swapped[j] = slice[j + 1]!;
        swapped[j + 1] = slice[j]!;
      }
      utf16.push(swapped.toString('utf16le'));
      i += 20;
    }
  }
  const utf8 = buf.toString('utf8');
  const text_sample = `${chunks.join(' ')}\n${utf16.join(' ')}\n${utf8}`
    .replace(/[^\p{L}\p{N}\p{P}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);

  const rawUtf8 = buf.toString('utf8');
  const rawUtf16 = buf.toString('utf16le');
  const rawBlob = `${text_sample}\n${rawUtf8}\n${rawUtf16}`;
  const has_cjk = /[\u4e00-\u9fff]/.test(rawBlob);
  const tradMarks = (rawBlob.match(/[門東車體國與發語題關總結章節體驗佈]/g) ?? []).length;
  const simpMarks = (rawBlob.match(/[门东车体国与发语题关总结章节体验布]/g) ?? []).length;
  const has_traditional = tradMarks > 0 && tradMarks >= simpMarks * 0.5;
  const leakRe =
    /@cf\/|glm-4\.7|gemini-|deepseek-|gpt-4|claude-|seedream|workers-ai|openrouter/gi;
  const model_leaks = [...new Set(rawBlob.match(leakRe) ?? [])];

  return {
    header_ok,
    page_count,
    image_xobjects,
    text_sample: text_sample.slice(0, 800),
    has_cjk,
    has_traditional,
    model_leaks,
  };
}

function mdEscape(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function renderMarkdown(report: Record<string, unknown>): string {
  const grill = report.grill as {
    turns: GrillTurn[];
    asked: string[];
    enough_to_start: boolean;
    verdict: string;
    failures: string[];
  };
  const timing = report.timing as TimingRow[];
  const quality = report.quality as { items: QualityItem[]; overall: string };
  const crew = report.crew as {
    id?: string;
    steps?: Array<{ role_label?: string; worker_ref?: string; expected_output?: string; prompt?: string }>;
  };
  const execute = report.execute as Record<string, unknown>;

  const lines = [
    '# Grill → 插圖研究 PDF E2E',
    '',
    `> 探測時間：${report.probed_at}`,
    `> 通路：本機 Assistant HTTP（\`${API}\`），locale=${LOCALE}`,
    `> 首句：${USER_TEXT}`,
    `> 主題回覆：${TOPIC}`,
    '',
    '## 總覽',
    '',
    '| 項 | 值 |',
    '|---|---|',
    `| 結果 | **${report.overall}** |`,
    `| Grill 夠不夠 | ${grill.enough_to_start ? 'PASS' : 'FAIL'} — ${mdEscape(grill.verdict)} |`,
    `| Build-crew | ${report.build_status ?? '—'} |`,
    `| Execute | ${execute?.status ?? '—'} |`,
    `| 產出檔案 | ${report.artifact_path ?? '（無）'} |`,
    `| 總牆鐘 | ${timing.find((t) => t.phase === 'total_wall')?.ms ?? '—'} ms |`,
    '',
    '## Grill 提問紀錄',
    '',
    '| # | ms | field | question | reply | CTA |',
    '|---|---|---|---|---|---|',
  ];

  for (const t of grill.turns) {
    lines.push(
      `| ${t.turn} | ${t.ms} | ${t.brief_field ?? '—'} | ${mdEscape(t.question.slice(0, 80))} | ${mdEscape(t.reply.slice(0, 40))} | ${t.build_crew_cta} |`,
    );
  }

  lines.push(
    '',
    `問過的槽：${grill.asked.join(', ') || '（無）'}`,
    '',
    grill.failures.length ? `缺口：${grill.failures.join('；')}` : '缺口：無',
    '',
    '## 夠不夠開始（enough-to-start）',
    '',
    grill.enough_to_start
      ? 'Grill 有問研究類型、主題、要不要插圖、視覺風格、篇幅，且未在 CTA 前用 confirm 直接開跑。'
      : `未通過：${grill.failures.join('；')}`,
    '',
    '## 計時',
    '',
    '| phase | ms | note |',
    '|---|---|---|',
  );
  for (const t of timing) {
    lines.push(`| ${t.phase} | ${t.ms} | ${mdEscape(t.note ?? '')} |`);
  }

  lines.push('', '## Crew 拓撲', '');
  if (crew?.steps?.length) {
    lines.push('| # | role | worker_ref | expected_output |', '|---|---|---|---|');
    crew.steps.forEach((s, i) => {
      lines.push(
        `| ${i + 1} | ${s.role_label ?? '—'} | \`${s.worker_ref ?? ''}\` | ${s.expected_output ?? '—'} |`,
      );
    });
    lines.push('', '### Writer / 步驟提示（結構抽樣）', '');
    for (const s of crew.steps) {
      const p = (s.prompt ?? '').slice(0, 280).replace(/\n/g, ' ');
      lines.push(`- **${s.role_label ?? s.worker_ref}**：${mdEscape(p)}`);
    }
  } else {
    lines.push('_尚未建立 Crew_');
  }

  lines.push('', '## 品質檢查', '', '| id | pass | detail |', '|---|---|---|');
  for (const q of quality.items) {
    lines.push(`| \`${q.id}\` | ${q.pass ? 'PASS' : 'FAIL'} | ${mdEscape(q.detail)} |`);
  }
  lines.push('', `品質總評：**${quality.overall}**`, '');

  if (execute?.blocked) {
    lines.push('## Execute 受阻', '', '```', String(execute.error ?? execute.blocked), '```', '');
  }

  lines.push(
    '',
    '## 缺口',
    '',
    '- Open: Grill turn 1 `content_topic` can still render 简体（「主题／内容是什么？」）when the reply is a short choice label with no trad/simp markers. T0/T2–T4 stay zh-TW.',
    '- Prior 15:39 HKT: partial, wall 253498 ms, QC 6/10. Researcher 35037 ms timeout then 29s ok. PDF 2.98 MB, 2 pages, 1 image.',
    '- Prior 15:47 HKT: fail, wall 114528 ms. Grill T0 22462 ms. Same 1 image vs scale 3–5.',
    '- Fixed 16:03 HKT: script pass, wall 314807 ms, PDF 6 pages, **5 images**. Grill T0 60 ms (server-owned research_kind). Researcher 35s cap raised to 60s. `step_3_output` caption leak fixed.',
    '- Do not drop the 15:39 / 15:47 numbers when rewriting this section.',
    '',
  )

  lines.push(
    '',
    '## 方法',
    '',
    '1. `POST /v1/auth/test-session`（dev）',
    '2. `POST /v1/chats` + Grill 選項（`choice_id`，與 UI 相同）',
    '3. 槽滿後只走 `POST /v1/chats/:id/actions/build-crew`（不在訊息裡 confirm）',
    '4. `POST /v1/quotes` → `POST /v1/tasks` → poll（與 Run Crew 相同）',
    '5. 下載 artifact，跑 `validatePdfSemantics` + 影像／語系／leak 探針',
    '',
  );
  return lines.join('\n');
}

async function main(): Promise<void> {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const wall0 = nowMs();
  const timing: TimingRow[] = [];
  const grillTurns: GrillTurn[] = [];
  const asked = new Set<string>();
  const grillFailures: string[] = [];
  let overall = 'partial';
  let cookie = '';
  let sessionId = '';
  let crewId: string | undefined;
  let crewSteps: Array<{
    role_label?: string;
    worker_ref?: string;
    expected_output?: string;
    prompt?: string;
  }> = [];
  let buildStatus: string | number = 'not_run';
  let execute: Record<string, unknown> = { status: 'not_run' };
  let artifactPath: string | null = null;
  const qualityItems: QualityItem[] = [];

  try {
    const secret = loadTestSecret();
    const authT0 = nowMs();
    const ts = await api('/auth/test-session', '', {
      method: 'POST',
      body: { secret, email: 'bernardtai@gmail.com', credits: 50_000, locale: LOCALE },
    });
    timing.push({ phase: 'auth_test_session', ms: elapsed(authT0) });
    if (ts.status !== 200 || !ts.setCookie) {
      throw new Error(`auth blocked HTTP ${ts.status}: ${JSON.stringify(ts.body).slice(0, 240)}`);
    }
    cookie = ts.setCookie.split(';')[0]!;
    if (!cookie.startsWith(COOKIE_PREFIX)) cookie = `${COOKIE_PREFIX}${cookie}`;

    const sess = await api('/auth/session', cookie);
    if (sess.status !== 200 || !unwrap(sess.body)?.user) {
      throw new Error(`session check HTTP ${sess.status}`);
    }
    console.error(`→ auth ${unwrap(sess.body).user.email}`);

    const createT0 = nowMs();
    const created = await api('/chats', cookie, {
      method: 'POST',
      body: { message: USER_TEXT, title: 'e2e illustrated research pdf' },
      timeoutMs: 120_000,
    });
    timing.push({ phase: 'chat_create_first_grill', ms: elapsed(createT0) });
    if (created.status !== 201) {
      throw new Error(`create chat HTTP ${created.status}: ${JSON.stringify(created.body).slice(0, 300)}`);
    }
    const createdData = unwrap(created.body);
    sessionId = createdData?.id ?? createdData?.session?.id;
    if (!sessionId) throw new Error(`no session id: ${JSON.stringify(created.body).slice(0, 200)}`);

    let pr: PlannerResult | null =
      createdData?.messages ? lastAssistantPlanner(createdData.messages) : null;
    if (!pr) {
      const msgs = await api(`/chats/${sessionId}/messages`, cookie);
      pr = lastAssistantPlanner(unwrap(msgs.body)?.messages ?? []);
    }

    const recordTurn = (turn: number, ms: number, result: PlannerResult | null, reply: string, choiceId: string | null) => {
      const field = result?.brief_field ?? null;
      if (field === 'research_kind') asked.add('research_kind');
      if (field === 'content_topic') asked.add('content_topic');
      if (field === 'scale') asked.add('scale');
      if (field === 'deliverable') asked.add('deliverable');
      if (field === 'style_media') {
        const kind = classifyStyleTurn(result);
        if (kind === 'illustration') asked.add('style_media_illustration');
        if (kind === 'visual') asked.add('style_media_visual');
        if (kind === 'other') asked.add('style_media_other');
      }
      if (field === 'confirm') asked.add('confirm');
      grillTurns.push({
        turn,
        ms,
        brief_field: field,
        question: result?.question ?? result?.questions?.[0] ?? result?.kind ?? '',
        options: (result?.options ?? []).map((o) => ({ id: o.id, label: o.label })),
        reply,
        choice_id: choiceId,
        planner_kind: result?.kind ?? 'none',
        build_crew_cta: Boolean(result?.build_crew_cta),
      });
    };

    recordTurn(0, timing[timing.length - 1]!.ms, pr, '(first assistant)', null);

    for (let turn = 1; turn <= 10; turn++) {
      if (pr?.build_crew_cta) break;
      const decision = decideReply(pr, asked);
      if (decision === 'cta') break;
      if (decision === 'stuck') {
        grillFailures.push(`stuck at turn ${turn} kind=${pr?.kind} field=${pr?.brief_field}`);
        break;
      }
      if (pr?.brief_field === 'confirm') {
        grillFailures.push('confirm without CTA — would start without build-crew');
        break;
      }
      const t0 = nowMs();
      const posted = await api(`/chats/${sessionId}/messages`, cookie, {
        method: 'POST',
        body: {
          content: decision.content,
          ...(decision.choice_id
            ? { choice_id: decision.choice_id, choice_label: decision.choice_label }
            : {}),
        },
        timeoutMs: 120_000,
      });
      const ms = elapsed(t0);
      timing.push({
        phase: `grill_turn_${turn}_${pr?.brief_field ?? 'unknown'}`,
        ms,
      });
      if (posted.status >= 400) {
        grillFailures.push(
          `grill HTTP ${posted.status}: ${JSON.stringify(posted.body).slice(0, 240)}`,
        );
        break;
      }
      const pdata = unwrap(posted.body);
      pr = pdata?.planner_result ?? plannerFromAssistant(pdata?.assistant_message);
      recordTurn(turn, ms, pr, decision.content, decision.choice_id ?? null);
      if (pr?.build_crew_cta) break;
    }

    if (!asked.has('research_kind')) grillFailures.push('skipped research_kind');
    if (!asked.has('content_topic')) grillFailures.push('skipped content_topic');
    if (!asked.has('style_media_illustration')) grillFailures.push('skipped illustration (style_media yes/no)');
    if (!asked.has('style_media_visual')) grillFailures.push('skipped visual style (required when illustrated)');
    if (!asked.has('scale')) grillFailures.push('skipped scale/format');
    if (asked.has('confirm') && !pr?.build_crew_cta) {
      grillFailures.push('confirmed without build-crew CTA');
    }

    const enoughToStart = grillFailures.length === 0 && Boolean(pr?.build_crew_cta);

    qualityItems.push({
      id: 'grill.enough_to_start',
      pass: enoughToStart,
      detail: enoughToStart
        ? `asked ${[...asked].join(',')}`
        : grillFailures.join('; ') || `cta=${Boolean(pr?.build_crew_cta)} asked=${[...asked].join(',')}`,
    });

    const buildT0 = nowMs();
    const build = await api(`/chats/${sessionId}/actions/build-crew`, cookie, {
      method: 'POST',
      body: {},
      timeoutMs: 180_000,
    });
    timing.push({ phase: 'build_crew', ms: elapsed(buildT0) });
    buildStatus = build.status;
    const buildData = unwrap(build.body);
    crewId = buildData?.crew_id ?? buildData?.crew?.id;
    crewSteps = (buildData?.crew?.steps ?? []).map((s: any) => ({
      role_label: s.role_label,
      worker_ref: s.worker_ref,
      expected_output: s.expected_output,
      prompt: s.prompt,
    }));

    if (build.status !== 201 || !crewId || !crewSteps.length) {
      const err = build.body?.error;
      execute = {
        status: 'blocked_before_execute',
        blocked: true,
        error: `build-crew HTTP ${build.status}: ${err?.code ?? ''} ${err?.message ?? JSON.stringify(build.body).slice(0, 360)}`,
      };
      qualityItems.push({
        id: 'crew.four_step_illustrated',
        pass: false,
        detail: `build failed; steps=${crewSteps.length}`,
      });
    } else {
      const roles = crewSteps.map((s) => `${s.role_label ?? ''} ${s.worker_ref ?? ''}`.toLowerCase());
      const hasResearcher = roles.some((r) => /research|研究/.test(r));
      const hasWriter = roles.some((r) => /writer|文員|撰/.test(r));
      const hasDesigner = roles.some((r) => /design|設計|designer|graphic/.test(r));
      const hasAssembler = roles.some((r) => /assembl|組裝|document_assembler/.test(r));
      qualityItems.push({
        id: 'crew.four_step_illustrated',
        pass: crewSteps.length === 4 && hasResearcher && hasWriter && hasDesigner && hasAssembler,
        detail: `steps=${crewSteps.length} R=${hasResearcher} W=${hasWriter} D=${hasDesigner} A=${hasAssembler}`,
      });

      const writerPrompt = crewSteps.find((s) => /writer|文員/i.test(`${s.role_label} ${s.worker_ref}`))?.prompt ?? '';
      qualityItems.push({
        id: 'crew.writer_structured_ir',
        pass: /markdown|標題|heading|章節|結構/i.test(writerPrompt) && !/自己出\s*PDF|emit a pdf yourself/i.test(writerPrompt),
        detail: writerPrompt.slice(0, 160) || 'no writer prompt',
      });

      const quoteT0 = nowMs();
      let q = await api('/quotes', cookie, {
        method: 'POST',
        body: { source_type: 'crew', source_id: crewId, input: { text: `${USER_TEXT}。主題：${TOPIC}。語系：zh-TW。需要插圖。` } },
      });
      timing.push({ phase: 'quote', ms: elapsed(quoteT0) });
      const quoteId = unwrap(q.body)?.id;
      if (q.status !== 201 || !quoteId) {
        const err = q.body?.error;
        execute = {
          status: 'blocked_quote',
          blocked: true,
          error: `quote HTTP ${q.status}: ${err?.code ?? ''} ${err?.message ?? JSON.stringify(q.body).slice(0, 360)}`,
        };
      } else {
        const taskT0 = nowMs();
        const t = await api('/tasks', cookie, { method: 'POST', body: { quote_id: quoteId } });
        const taskId = unwrap(t.body)?.id;
        if (t.status !== 201 || !taskId) {
          timing.push({ phase: 'task_create', ms: elapsed(taskT0) });
          const err = t.body?.error;
          execute = {
            status: 'blocked_task',
            blocked: true,
            error: `task HTTP ${t.status}: ${err?.code ?? ''} ${err?.message ?? JSON.stringify(t.body).slice(0, 360)}`,
          };
        } else {
          const timeoutMs = Number(argVal('--timeout-sec') ?? 720) * 1000;
          const deadline = Date.now() + timeoutMs;
          let task: any = { status: 'unknown' };
          while (Date.now() < deadline) {
            const r = await api(`/tasks/${taskId}`, cookie);
            task = unwrap(r.body) ?? {};
            if (['succeeded', 'failed', 'cancelled'].includes(task.status)) break;
            await new Promise((res) => setTimeout(res, 4000));
          }
          timing.push({ phase: 'task_execute_wall', ms: elapsed(taskT0) });

          const stepTimings: TimingRow[] = [];
          for (const step of task.steps ?? []) {
            const ms = isoDeltaMs(step.started_at, step.finished_at);
            const label = `step_${step.step_order}_${step.worker_id ?? 'worker'}`;
            if (ms != null) {
              stepTimings.push({ phase: label, ms, note: step.status });
              timing.push({ phase: label, ms, note: step.status });
            } else {
              timing.push({ phase: label, ms: -1, note: `${step.status} (no timestamps)` });
            }
          }

          execute = {
            status: task.status,
            task_id: taskId,
            quote_id: quoteId,
            error: task.error_message ?? task.error_code ?? null,
            steps: task.steps,
            step_timings: stepTimings,
            artifact_ids: task.output_artifact_ids ?? [],
            blocked: task.status !== 'succeeded',
          };

          if (task.status !== 'succeeded') {
            execute.blocked = true;
            execute.error =
              execute.error ||
              `task ${task.status} ${task.error_code ?? ''} ${JSON.stringify(task.steps ?? []).slice(0, 400)}`;
            const timeoutish = /exceeded 35s|PROVIDER_EXECUTE_FAILED/i.test(String(execute.error));
            if (timeoutish) {
              const retryT0 = nowMs();
              const q2 = await api('/quotes', cookie, {
                method: 'POST',
                body: {
                  source_type: 'crew',
                  source_id: crewId,
                  input: { text: `${USER_TEXT}。主題：${TOPIC}。語系：zh-TW。需要插圖。` },
                },
              });
              const quoteId2 = unwrap(q2.body)?.id;
              if (q2.status === 201 && quoteId2) {
                const t2 = await api('/tasks', cookie, { method: 'POST', body: { quote_id: quoteId2 } });
                const taskId2 = unwrap(t2.body)?.id;
                if (t2.status === 201 && taskId2) {
                  const deadline2 = Date.now() + timeoutMs;
                  while (Date.now() < deadline2) {
                    const r2 = await api(`/tasks/${taskId2}`, cookie);
                    task = unwrap(r2.body) ?? {};
                    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) break;
                    await new Promise((res) => setTimeout(res, 4000));
                  }
                  timing.push({ phase: 'task_execute_retry_wall', ms: elapsed(retryT0) });
                  execute = {
                    ...execute,
                    retry: true,
                    status: task.status,
                    task_id: taskId2,
                    quote_id: quoteId2,
                    error: task.error_message ?? task.error_code ?? execute.error,
                    steps: task.steps,
                    artifact_ids: task.output_artifact_ids ?? [],
                    blocked: task.status !== 'succeeded',
                  };
                  for (const step of task.steps ?? []) {
                    const ms = isoDeltaMs(step.started_at, step.finished_at);
                    timing.push({
                      phase: `retry_step_${step.step_order}_${step.worker_id ?? 'worker'}`,
                      ms: ms ?? -1,
                      note: step.status,
                    });
                  }
                }
              }
            }
          }
          if (task.status === 'succeeded') {
            const artifactId = (task.output_artifact_ids ?? [])[0];
            if (!artifactId) {
              execute.blocked = true;
              execute.error = 'succeeded but no output artifact';
            } else {
              const dlT0 = nowMs();
              const dl = await fetch(`${API}/artifacts/${artifactId}/download`, {
                headers: { Cookie: cookie },
                signal: AbortSignal.timeout(60_000),
              });
              const buf = Buffer.from(await dl.arrayBuffer());
              timing.push({ phase: 'artifact_download', ms: elapsed(dlT0) });
              const ext = (dl.headers.get('Content-Type') ?? '').includes('wordprocessingml')
                ? 'docx'
                : 'pdf';
              artifactPath = join(ARTIFACT_DIR, `illustrated-research-${Date.now()}.${ext}`);
              writeFileSync(artifactPath, buf);

              const pdfGates = validatePdfSemantics(buf, { minBytes: 2000 });
              for (const g of pdfGates) {
                qualityItems.push({ id: g.gate_id, pass: g.ok, detail: g.detail });
              }
              const sig = extractPdfSignals(buf);
              qualityItems.push({
                id: 'pdf.structure_pages',
                pass: sig.page_count >= 2,
                detail: `pages=${sig.page_count}`,
              });
              qualityItems.push({
                id: 'pdf.embedded_images',
                pass: sig.image_xobjects >= 1,
                detail: `Subtype/Image=${sig.image_xobjects}`,
              });
              qualityItems.push({
                id: 'pdf.not_one_blob',
                pass: sig.page_count >= 2 || /第.|章|摘要|目錄|heading/i.test(sig.text_sample),
                detail: `pages=${sig.page_count} sample=${sig.text_sample.slice(0, 80)}`,
              });
              qualityItems.push({
                id: 'pdf.language_zh_tw',
                pass: sig.has_cjk && sig.has_traditional,
                detail: `cjk=${sig.has_cjk} traditional_probe=${sig.has_traditional} (compressed PDF text is lossy)`,
              });
              qualityItems.push({
                id: 'pdf.image_count_vs_illustrated_scale',
                pass: sig.image_xobjects >= 2,
                detail: `embedded=${sig.image_xobjects} (loop default N=2; gate >= 2)`,
              });
              qualityItems.push({
                id: 'pdf.no_model_id_leak',
                pass: sig.model_leaks.length === 0,
                detail: sig.model_leaks.length ? sig.model_leaks.join(',') : 'none',
              });
              qualityItems.push({
                id: 'pdf.semantic_gates',
                pass: allGatesPass(pdfGates),
                detail: pdfGates.map((g) => `${g.gate_id}:${g.ok}`).join(','),
              });
              execute = {
                ...execute,
                blocked: false,
                download_http: dl.status,
                bytes: buf.length,
                content_type: dl.headers.get('Content-Type'),
                pdf_signals: sig,
              };
            }
          }
        }
      }
    }

    const grillEnough = enoughToStart;
    const qualityFail = qualityItems.filter((q) => !q.pass);
    const executeOk = execute.status === 'succeeded' && !execute.blocked;
    if (grillEnough && executeOk && qualityFail.length === 0) overall = 'pass';
    else if (execute.blocked) overall = 'partial';
    else overall = 'fail';

    timing.push({ phase: 'total_wall', ms: elapsed(wall0) });

    const report = {
      probed_at: new Date().toISOString(),
      locale: LOCALE,
      api: API,
      user_text: USER_TEXT,
      topic: TOPIC,
      session_id: sessionId,
      overall,
      build_status: buildStatus,
      artifact_path: artifactPath,
      grill: {
        turns: grillTurns,
        asked: [...asked],
        required: [...REQUIRED_GRILL_FIELDS],
        enough_to_start: grillEnough,
        verdict: grillEnough ? 'asked required slots; CTA only via build-crew' : grillFailures.join('; '),
        failures: grillFailures,
      },
      crew: { id: crewId, steps: crewSteps },
      execute,
      timing,
      quality: {
        overall: qualityFail.length === 0 && executeOk ? 'pass' : qualityFail.length ? 'fail' : 'incomplete',
        items: qualityItems,
      },
    };

    writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));
    writeFileSync(REPORT_MD, renderMarkdown(report));
    console.log(
      JSON.stringify(
        {
          overall,
          grill_enough: grillEnough,
          execute: execute.status,
          artifact: artifactPath,
          json: REPORT_JSON,
          md: REPORT_MD,
          total_ms: timing.find((t) => t.phase === 'total_wall')?.ms,
        },
        null,
        2,
      ),
    );
    if (overall === 'fail') process.exitCode = 1;
  } catch (e) {
    timing.push({ phase: 'total_wall', ms: elapsed(wall0) });
    const error = e instanceof Error ? e.message : String(e);
    const report = {
      probed_at: new Date().toISOString(),
      locale: LOCALE,
      api: API,
      overall: 'fail',
      artifact_path: artifactPath,
      grill: {
        turns: grillTurns,
        asked: [...asked],
        required: [...REQUIRED_GRILL_FIELDS],
        enough_to_start: false,
        verdict: error,
        failures: [...grillFailures, error],
      },
      crew: { id: crewId, steps: crewSteps },
      execute: { status: 'error', blocked: true, error },
      timing,
      quality: { overall: 'incomplete', items: qualityItems },
      build_status: buildStatus,
    };
    writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));
    writeFileSync(REPORT_MD, renderMarkdown(report));
    console.error('fatal:', error);
    console.log(JSON.stringify({ overall: 'fail', json: REPORT_JSON, md: REPORT_MD }, null, 2));
    process.exitCode = 1;
  }
}

await main();
