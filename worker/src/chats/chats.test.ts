import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../app';
import type { Env } from '../env';
import { createTestDatabase, seedAuthSession } from '../test/sqlite-db';
import {
  createDocumentProposalContract,
  createExplicitConfirmationAction,
  elevateContractWithExplicitUserConfirmation,
  hashTaskContract,
  issueConfirmationReceipt,
} from '../planner/task-contract';

function createEnv(db: D1Database): Env {
  return {
    ENVIRONMENT: 'test',
    PUBLIC_APP_URL: 'http://localhost:5173',
    PUBLIC_API_URL: 'http://localhost:8787',
    TASK_QUEUE_MODE: 'inline',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:8787/v1/auth/google/callback',
    AUTH_COOKIE_NAME: 'btai_session',
    AUTH_SESSION_TTL_SECONDS: '604800',
    RUNWARE_API_KEY: 'test-runware-key',
    AI: createStubWorkersAi(),
    DB: db,
    KV: {
      async get() {
        return null;
      },
      async put() {},
      async delete() {},
    } as KVNamespace,
    ASSETS: {} as R2Bucket,
  };
}

function openDesignerCircuit(env: Env): void {
  env.KV = {
    async get() {
      return JSON.stringify({
        failures: 3,
        open_until: Date.now() + 60_000,
        last_kind: 'timeout',
      });
    },
    async put() {},
    async delete() {},
  } as unknown as KVNamespace;
}


async function seedReadyImage(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  id: string,
  userId = 'test-user-1',
) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (
         id, user_id, object_key, mime_type, byte_size, status, created_at, ready_at
       ) VALUES (?, ?, ?, 'image/jpeg', 12, 'ready', ?, ?)`,
    )
    .bind(id, userId, `uploads/${id}.jpg`, now, now)
    .run();
}

async function cookieFor(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  env: Env,
  userId = 'test-user-1',
) {
  const session = await seedAuthSession(db, env, userId);
  return `${env.AUTH_COOKIE_NAME}=${session.token}`;
}

async function walletSnapshot(db: Awaited<ReturnType<typeof createTestDatabase>>, userId: string) {
  return db
    .prepare(
      `SELECT balance_credits, reserved_credits, revision FROM wallets WHERE user_id = ?`,
    )
    .bind(userId)
    .first<{ balance_credits: number; reserved_credits: number; revision: number }>();
}

async function ledgerCount(db: Awaited<ReturnType<typeof createTestDatabase>>, userId: string) {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE user_id = ?`)
    .bind(userId)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

/** Answer pending style/scale grills, then confirm — mirrors one-question-per-turn UX. */
async function advanceBriefToCrewPlan(
  sessionId: string,
  cookie: string,
  env: Env,
  idPrefix: string,
): Promise<{
  planner_result: { kind: string; crew_id?: string; steps?: unknown[] };
  session: { crew_ref: string | null };
  assistant_message?: { planner_result?: { kind: string; steps?: unknown[] } };
}> {
  for (let i = 0; i < 6; i++) {
    const list = await app.request(
      `/v1/chats/${sessionId}/messages`,
      { headers: { Cookie: cookie } },
      env,
    );
    const listed = (await list.json()) as {
      data: {
        messages: Array<{
          role: string;
          planner_result?: {
            kind: string;
            brief_field?: string;
            options?: Array<{ id: string; label: string }>;
            crew_id?: string;
            steps?: unknown[];
          } | null;
        }>;
      };
    };
    const last = [...listed.data.messages].reverse().find((m) => m.role === 'assistant');
    const pr = last?.planner_result;
    if (!pr) throw new Error('missing assistant planner_result');
    if (pr.kind === 'crew_plan') {
      return {
        planner_result: pr,
        session: { crew_ref: pr.crew_id ?? null },
      };
    }
    if (pr.kind === 'no_match' && pr.build_crew_cta) {
      const build = await app.request(
        `/v1/chats/${sessionId}/actions/build-crew`,
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
        env,
      );
      if (build.status === 201) {
        const body = (await build.json()) as {
          data: {
            crew_id: string;
            assistant_message: { planner_result?: { kind: string; crew_id?: string; steps?: unknown[] } };
          };
        };
        const plan = body.data.assistant_message.planner_result;
        expect(plan?.kind).toBe('crew_plan');
        return {
          planner_result: plan ?? { kind: 'crew_plan', crew_id: body.data.crew_id },
          session: { crew_ref: body.data.crew_id },
        };
      }
      if (build.status === 400) {
        const err = (await build.json()) as {
          code: string;
          message: string;
          details?: { questions?: string[] };
        };
        if (err.code === 'NEED_CLARIFICATION') {
          return {
            planner_result: {
              kind: 'need_clarification',
              question: err.message,
              questions: err.details?.questions ?? [err.message],
              build_crew_cta: false,
            },
            session: { crew_ref: null },
          };
        }
      }
      expect(build.status).toBe(201);
    }
    if (pr.kind !== 'need_clarification') {
      throw new Error(`unexpected planner kind ${pr.kind}`);
    }

    const field = pr.brief_field ?? 'deliverable';
    if (field === 'confirm') {
      // Legacy confirm grill → build-crew CTA path (no message-path auto-draft).
      const res = await app.request(
        `/v1/chats/${sessionId}/messages`,
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: '準備好了，開始建立 Crew',
            choice_id: 'confirm',
            choice_label: '準備好了，開始建立',
            client_message_id: `${idPrefix}-confirm-${i}`,
          }),
        },
        env,
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as {
        data: {
          planner_result: { kind: string; build_crew_cta?: boolean; crew_id?: string; steps?: unknown[] };
          session: { crew_ref: string | null };
        };
      };
      if (body.data.planner_result.kind === 'crew_plan') {
        return body.data;
      }
      expect(body.data.planner_result.build_crew_cta).toBe(true);
      const build = await app.request(
        `/v1/chats/${sessionId}/actions/build-crew`,
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
        env,
      );
      expect(build.status).toBe(201);
      const built = (await build.json()) as {
        data: {
          crew_id: string;
          assistant_message: { planner_result?: { kind: string; crew_id?: string; steps?: unknown[] } };
        };
      };
      const plan = built.data.assistant_message.planner_result;
      return {
        planner_result: plan ?? { kind: 'crew_plan', crew_id: built.data.crew_id },
        session: { crew_ref: built.data.crew_id },
      };
    }

    let choice = pr.options?.[0];
    if (field === 'style_media') {
      // P1-5: text-only is rejected (no silent image downgrade). Prefer keep/illustrate.
      choice =
        pr.options?.find(
          (o) =>
            o.id !== 'text-only' &&
            o.id !== 'text_only' &&
            o.id !== 'no-illustrations',
        ) ?? choice;
    } else if (field === 'scale') {
      choice = pr.options?.find((o) => o.id === 'medium' || o.id === '5s') ?? choice;
    }
    if (!choice) throw new Error(`no options for ${field}`);

    const res = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: choice.label,
          choice_id: choice.id,
          choice_label: choice.label,
          client_message_id: `${idPrefix}-${field}-${i}`,
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
  }
  throw new Error('brief grill exceeded');
}

function plannerStubContent(system: string, userTextRaw: string): Record<string, unknown> {
  const userText = userTextRaw.toLowerCase();

  if (/crew drafter|WORKERS_ALLOWLIST|draft a my crew/i.test(system + userText)) {
    if (/quantum|teleport|invented-tool/.test(userText)) {
      return {
        kind: 'capability_gap',
        message: 'Published roles cannot cover quantum teleportation yet.',
        questions: ['Can you rephrase with video, PDF, or writing roles?'],
      };
    }
    const refs = [...system.matchAll(/"worker_ref":"(wkr_[a-f0-9]{24})"/g)].map((m) => m[1]!);
    const roles = [...system.matchAll(/"role_title":"([^"]+)"/g)].map((m) => m[1]!);
    if (refs.length === 0) {
      return {
        kind: 'capability_gap',
        message: 'No published workers are available to draft a crew right now.',
      };
    }
    if (/壁紙|壁纸|wallpaper|插畫|插画|畫一|画一|水墨|海報|海报|illustration|\bt2i\b/.test(userText)) {
      const designIdx = roles.findIndex((r) =>
        /design|設計師|设计师|graphic|illustrat|繪圖|绘图/i.test(r),
      );
      const idx = designIdx >= 0 ? designIdx : 0;
      return {
        kind: 'crew_plan',
        title: 'Still image crew',
        summary: 'Graphic designer generates a still image.',
        steps: [
          {
            worker_ref: refs[idx],
            role_label: roles[idx] ?? 'Designer',
            prompt: userText.slice(0, 240) || 'Generate a still image from the brief.',
            reads: ['user_input'],
            writes: ['step_1_output'],
          },
        ],
      };
    }
    if (/pdf|推廣|推广|報告|报告|document|promo/.test(userText + system)) {
      const assemblerIdx = roles.findIndex((r) => /組裝|assembl/i.test(r));
      const writerIdx = roles.findIndex((r) =>
        /作家|writer|文員|文员|clerk|研究|research/i.test(r),
      );
      const wIdx = writerIdx >= 0 ? writerIdx : 0;
      const aIdx = assemblerIdx >= 0 ? assemblerIdx : Math.min(1, refs.length - 1);
      const writerRef = refs[wIdx]!;
      const assemblerRef = refs[aIdx]!;
      return assemblerRef !== writerRef
        ? {
            kind: 'crew_plan',
            title: 'Promo plan PDF crew',
            summary: 'Writer then document assembler for PDF.',
            steps: [
              {
                worker_ref: writerRef,
                role_label: roles[wIdx] ?? 'Writer',
                prompt: 'Draft structured Markdown for the promo plan.',
                reads: ['user_input'],
                writes: ['step_1_output'],
              },
              {
                worker_ref: assemblerRef,
                role_label: roles[aIdx] ?? 'Document Assembler',
                prompt: 'Assemble Markdown into PDF.',
                reads: ['step_1_output'],
                writes: ['step_2_output'],
              },
            ],
          }
        : {
            kind: 'draft',
            title: 'Custom draft crew',
            description: 'Drafted from chat requirement',
            steps: [
              {
                worker_ref: writerRef,
                role_label: roles[wIdx] ?? 'Worker',
                prompt: 'Complete the user request with your role abilities.',
                reads: ['user_input'],
                writes: ['step_1_output'],
              },
            ],
          };
    }
    return {
      kind: 'draft',
      title: 'Custom draft crew',
      description: 'Drafted from chat requirement',
      steps: [
        {
          worker_ref: refs[0],
          role_label: roles[0] ?? 'Worker',
          prompt: 'Complete the user request with your role abilities.',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
      ],
    };
  }

  if (userText.length < 8 || /^(hi|hello|hey)\b/.test(userText)) {
    return {
      kind: 'need_clarification',
      question: 'What output do you need?',
      recommendation: 'A short video is a good starting point.',
      options: [
        { id: 'video', label: 'Short video' },
        { id: 'pdf', label: 'Illustrated PDF' },
        { id: 'text', label: 'Text / research' },
      ],
      questions: ['What output do you need?', 'Any constraints?'],
      build_crew_cta: false,
    };
  }
  if (/準備好|准备好|開始建立|开始建立|build crew|go ahead/.test(userText)) {
    return {
      kind: 'no_match',
      summary: 'Confirmed — drafting a private My Crew.',
      build_crew_cta: true,
      brief: { confirmed: true },
    };
  }
  if (/食谱|食譜|糖醋|图文并茂|圖文並茂|pdf文件|pdf 文件|煮糖醋/.test(userText)) {
    return {
      kind: 'need_clarification',
      question: '这份内容大概多长？',
      recommendation: '图文并茂 PDF，建议选中等篇幅。',
      options: [
        { id: 'short', label: '短' },
        { id: 'medium', label: '中（约 1500–2500 字／3–5 张图）' },
        { id: 'long', label: '长' },
      ],
      questions: ['这份内容大概多长？'],
      brief_field: 'scale',
      build_crew_cta: false,
      confidence: 0.9,
      brief: {
        deliverable: 'pdf',
        deliverables: ['pdf'],
        goals: {
          research: false,
          text: true,
          image: true,
          video: false,
          document: true,
          transform: false,
        },
        content_topic: '糖醋排骨食谱',
        style_media: '图文并茂',
        scale: null,
        confirmed: false,
      },
    };
  }
  if (/壁紙|壁纸|wallpaper|賽博|赛博|夜景|水墨|画一张|畫一張/.test(userText)) {
    return {
      kind: 'need_clarification',
      question: 'Ready to build this image crew?',
      recommendation: '赛博朋克城市夜景壁纸',
      options: [{ id: 'confirm', label: '准备好了，开始建立' }],
      questions: ['Ready to build?'],
      brief_field: 'confirm',
      build_crew_cta: false,
      confidence: 0.9,
      brief: {
        deliverable: 'image',
        deliverables: ['image'],
        goals: {
          research: false,
          text: false,
          image: true,
          video: false,
          document: false,
          transform: false,
        },
        content_topic: '赛博朋克城市夜景壁纸',
        style_media: '赛博朋克',
        scale: '1 image',
        confirmed: false,
      },
    };
  }
  return {
    kind: 'need_clarification',
    question: 'Any preferred style or scale?',
    recommendation: 'Text-first PDF or ≤5s video are solid defaults.',
    options: [
      { id: 'text-pdf', label: 'Text PDF, no illustrations' },
      { id: 'illustrated', label: 'Need illustrations' },
      { id: 'short-video', label: 'Short video ≤5s' },
    ],
    questions: ['Any preferred style or scale?'],
    build_crew_cta: false,
  };
}

function createStubWorkersAi(): NonNullable<Env['AI']> {
  return {
    async run(_model: string, input: Record<string, unknown>) {
      const messages =
        (input.messages as Array<{ role: string; content: string }> | undefined) ?? [];
      const system = messages.find((m) => m.role === 'system')?.content ?? '';
      const userText =
        [...messages]
          .reverse()
          .find((m) => m.role === 'user' && !m.content.includes('invalid'))
          ?.content ?? '';
      const content = plannerStubContent(system, userText);
      return {
        response: JSON.stringify(content),
        usage: { prompt_tokens: 12, completion_tokens: 30 },
      };
    },
  } as NonNullable<Env['AI']>;
}

function stubOpenRouterPlanner() {
  // Legacy name kept for call sites; Runware fallback still uses fetch if CF fails.
  const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
    const prompt = String(body[0]?.positivePrompt ?? body[0]?.prompt ?? '');
    const content = plannerStubContent('', prompt);
    return new Response(
      JSON.stringify({
        data: [
          {
            taskUUID: String(body[0]?.taskUUID ?? 't'),
            text: JSON.stringify(content),
            usage: { promptTokens: 8, completionTokens: 12 },
            cost: 0.00002,
          },
        ],
      }),
      { status: 200 },
    );
  });
  vi.stubGlobal('fetch', fetchImpl);
  return fetchImpl;
}

describe('Chats API + Workers AI planner', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createEnv(db);
    stubOpenRouterPlanner();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('requires auth for chat list', async () => {
    const response = await app.request('/v1/chats', {}, env);
    expect(response.status).toBe(401);
  });

  it('advances deterministic Grill when Workers AI and Runware are missing (no hard 503 loop)', async () => {
    const noKey = { ...env, AI: undefined, RUNWARE_API_KEY: undefined };
    const cookie = await cookieFor(db, noKey);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'No key' }),
      },
      noKey,
    );
    expect(create.status).toBe(201);
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const post = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '研究螢光蛙' }),
      },
      noKey,
    );
    // Providers unavailable → deterministic Grill advances (not infinite 503 / same question).
    expect(post.status).toBe(201);
    const body = (await post.json()) as {
      data: { planner_result: { kind: string; brief_field?: string; question?: string } };
    };
    expect(body.data.planner_result.kind).toBe('need_clarification');
    expect(JSON.stringify(body.data.planner_result)).not.toMatch(/deepseek|openrouter|runware/i);

    const firstField = body.data.planner_result.brief_field;
    expect(['deliverable', 'research_kind']).toContain(firstField);
    const firstChoice =
      firstField === 'research_kind'
        ? { content: '市場研究', choice_id: 'market', choice_label: '市場研究' }
        : { content: 'PDF', choice_id: 'pdf', choice_label: 'PDF' };
    const choosePdf = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(firstChoice),
      },
      noKey,
    );
    expect(choosePdf.status).toBe(201);
    const next = (await choosePdf.json()) as {
      data: { planner_result: { kind: string; brief_field?: string } };
    };
    expect(next.data.planner_result.kind).toBe('need_clarification');
    expect(next.data.planner_result.brief_field).not.toBe(firstField);
  });

  it('creates session, posts message, grills without drafting (confirm-before-draft)', async () => {
    const cookie = await cookieFor(db, env);
    const beforeWallet = await walletSnapshot(db, 'test-user-1');
    const beforeLedger = await ledgerCount(db, 'test-user-1');

    await seedReadyImage(db, 'asset-snow-chat');
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Snow idea', asset_ids: ['asset-snow-chat'] }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: { id: string; title: string; messages: unknown[] };
    };
    expect(created.data.title).toBe('Snow idea');
    expect(created.data.messages).toEqual([]);

    const post = await app.request(
      `/v1/chats/${created.data.id}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: 'I want a snow scene short video from a photo',
          client_message_id: 'local-msg-1',
        }),
      },
      env,
    );
    expect(post.status).toBe(201);
    const body = (await post.json()) as {
      data: {
        user_message: { role: string; content: string; seq: number };
        assistant_message: {
          role: string;
          content: string;
          planner_result: {
            kind: string;
            crew_id?: string;
            steps?: unknown[];
            build_crew_cta?: boolean;
          };
        };
        planner_result: { kind: string; crew_id?: string };
        session: { crew_ref: string | null; brief?: { confirmed?: boolean } };
        crew?: { id: string; visibility: string };
      };
    };
    expect(body.data.user_message.role).toBe('user');
    expect(body.data.assistant_message.role).toBe('assistant');
    expect(['need_clarification', 'no_match']).toContain(body.data.planner_result.kind);
    if (body.data.planner_result.kind === 'no_match') {
      expect(body.data.planner_result.build_crew_cta).toBe(true);
    }
    expect(body.data.session.crew_ref).toBeNull();
    expect(body.data.session.brief?.confirmed).not.toBe(true);
    expect(body.data.crew).toBeUndefined();
    expect(JSON.stringify(body.data)).not.toMatch(/deepseek|gemini|openrouter|moonshot/i);
    expect(JSON.stringify(body.data)).not.toMatch(/Structured PDF Studio|matches/i);

    const confirmBody = await advanceBriefToCrewPlan(
      created.data.id,
      cookie,
      env,
      'local-msg',
    );
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    expect(confirmBody.planner_result.crew_id).toMatch(/^crew_/);
    expect(confirmBody.session.crew_ref).toBe(confirmBody.planner_result.crew_id);

    const afterWallet = await walletSnapshot(db, 'test-user-1');
    const afterLedger = await ledgerCount(db, 'test-user-1');
    expect(afterWallet).toEqual(beforeWallet);
    expect(afterLedger).toBe(beforeLedger);
  });

  it('ready slots emit build_crew_cta without drafting until POST build-crew', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '画一张赛博朋克风格的城市夜景壁纸',
          client_message_id: 'cta-ready-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        crew_ref: string | null;
        messages: Array<{
          role: string;
          planner_result?: { kind: string; build_crew_cta?: boolean };
        }>;
      };
    };
    const ready = created.data.messages.find((m) => m.role === 'assistant')?.planner_result;
    expect(ready?.kind).toBe('no_match');
    expect(ready?.build_crew_cta).toBe(true);
    expect(created.data.crew_ref).toBeNull();

    const build = await app.request(
      `/v1/chats/${created.data.id}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(build.status).toBe(201);
  });

  it('confirm text on message path does not auto-draft when build_crew_cta is shown', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '画一张赛博朋克风格的城市夜景壁纸',
          client_message_id: 'cta-no-autodraft-1',
        }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const confirm = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '準備好了，開始建立 Crew',
          client_message_id: 'cta-no-autodraft-confirm',
        }),
      },
      env,
    );
    expect(confirm.status).toBe(201);
    const body = (await confirm.json()) as {
      data: {
        planner_result: { kind: string; build_crew_cta?: boolean };
        session: { crew_ref: string | null };
      };
    };
    expect(body.data.session.crew_ref).toBeNull();
    expect(body.data.planner_result.kind).toBe('no_match');
    expect(body.data.planner_result.build_crew_cta).toBe(true);
  });

  it('build-crew idempotency key replays same crew without duplicate draft', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '画一张赛博朋克风格的城市夜景壁纸',
          client_message_id: 'idem-ready-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;
    const idemKey = 'build-crew-idem-1';

    const build1 = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(build1.status).toBe(201);
    const crew1 = (await build1.json()) as { data: { crew_id: string } };

    const build2 = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(build2.status).toBe(201);
    const crew2 = (await build2.json()) as { data: { crew_id: string } };
    expect(crew2.data.crew_id).toBe(crew1.data.crew_id);

    const crewCount = await db
      .prepare(`SELECT COUNT(*) AS n FROM crews WHERE owner_user_id = ?`)
      .bind('test-user-1')
      .first<{ n: number }>();
    expect(Number(crewCount?.n ?? 0)).toBe(1);
  });

  it('returns clarification options for short prompts (no auto-draft)', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Clarify' }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const post = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'hi there', client_message_id: 'clarify-1' }),
      },
      env,
    );
    expect(post.status).toBe(201);
    const body = (await post.json()) as {
      data: {
        planner_result: {
          kind: string;
          options?: Array<{ id: string; label: string }>;
          question?: string;
        };
      };
    };
    expect(body.data.planner_result.kind).toBe('need_clarification');
    expect(body.data.planner_result.options?.length).toBeGreaterThan(0);
    expect(body.data.planner_result.question).toBeTruthy();
  });

  it('grills first then drafts My Crew after confirm (no public match card)', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Build a custom drone flight log montage with voiceover',
          client_message_id: 'local-create-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        messages: Array<{
          role: string;
          planner_result: { kind: string; crew_id?: string; build_crew_cta?: boolean } | null;
        }>;
        crew_ref: string | null;
      };
    };
    const assistant = created.data.messages.find((m) => m.role === 'assistant');
    expect(assistant?.planner_result?.kind).toBe('need_clarification');
    expect(created.data.crew_ref).toBeNull();

    const confirmBody = await advanceBriefToCrewPlan(
      created.data.id,
      cookie,
      env,
      'local-create',
    );
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    expect(confirmBody.planner_result.crew_id).toMatch(/^crew_/);
    expect(confirmBody.session.crew_ref).toBe(confirmBody.planner_result.crew_id);
  });

  it('focus sync: since_seq returns only newer messages; flush is idempotent', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Sync test' }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const post = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'hello there world!', client_message_id: 'c1' }),
      },
      env,
    );
    const turn = (await post.json()) as {
      data: { assistant_message: { seq: number } };
    };
    const cursor = turn.data.assistant_message.seq;

    const delta = await app.request(
      `/v1/chats/${sessionId}?since_seq=${cursor}`,
      { headers: { Cookie: cookie } },
      env,
    );
    expect(delta.status).toBe(200);
    const deltaBody = (await delta.json()) as { data: { messages: unknown[] } };
    expect(deltaBody.data.messages).toEqual([]);

    const flush = await app.request(
      `/v1/chats/${sessionId}/flush`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            { content: 'offline note about editing', client_message_id: 'flush-1' },
            { content: 'offline note about editing', client_message_id: 'flush-1' },
          ],
        }),
      },
      env,
    );
    expect(flush.status).toBe(200);
    const flushed = (await flush.json()) as {
      data: { messages: Array<{ client_message_id: string | null }> };
    };
    const flushedOnes = flushed.data.messages.filter((m) => m.client_message_id === 'flush-1');
    expect(flushedOnes).toHaveLength(1);
  });

  it('POST /messages resumes planner when flush left an orphan user row', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Orphan resume' }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const flush = await app.request(
      `/v1/chats/${sessionId}/flush`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            {
              content: 'please add illustrations and export a PDF',
              client_message_id: 'orphan-1',
            },
          ],
        }),
      },
      env,
    );
    expect(flush.status).toBe(200);

    const resume = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: 'please add illustrations and export a PDF',
          client_message_id: 'orphan-1',
        }),
      },
      env,
    );
    expect(resume.status).toBe(201);
    const body = (await resume.json()) as {
      data: {
        user_message: { client_message_id: string | null; seq: number };
        assistant_message: { role: string; seq: number };
      };
    };
    expect(body.data.user_message.client_message_id).toBe('orphan-1');
    expect(body.data.assistant_message.role).toBe('assistant');
    expect(body.data.assistant_message.seq).toBe(body.data.user_message.seq + 1);

    const listed = await app.request(`/v1/chats/${sessionId}`, { headers: { Cookie: cookie } }, env);
    const listedBody = (await listed.json()) as {
      data: { messages: Array<{ role: string; client_message_id: string | null }> };
    };
    const users = listedBody.data.messages.filter((m) => m.role === 'user');
    const assistants = listedBody.data.messages.filter((m) => m.role === 'assistant');
    expect(users).toHaveLength(1);
    expect(assistants).toHaveLength(1);
    expect(users[0]?.client_message_id).toBe('orphan-1');
  });

  it('ownership: other user gets 404', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Private' }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const now = new Date().toISOString();
    db.sqlite.run(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES ('test-user-2', 'other@example.com', 'Other', 'user', 'active', ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES ('test-user-2', 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES ('test-user-2', 1000, 0, 1, ?)`,
      [now],
    );

    const otherCookie = await cookieFor(db, env, 'test-user-2');
    const get = await app.request(`/v1/chats/${sessionId}`, { headers: { Cookie: otherCookie } }, env);
    expect(get.status).toBe(404);

    const post = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: otherCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'sneaky enough text here' }),
      },
      env,
    );
    expect(post.status).toBe(404);
  });

  it('message post idempotent by client_message_id', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Idem' }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const payload = {
      method: 'POST' as const,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Need a structured PDF report draft', client_message_id: 'idem-1' }),
    };
    const first = await app.request(`/v1/chats/${sessionId}/messages`, payload, env);
    const second = await app.request(`/v1/chats/${sessionId}/messages`, payload, env);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const a = (await first.json()) as { data: { user_message: { id: string } } };
    const b = (await second.json()) as { data: { user_message: { id: string } } };
    expect(b.data.user_message.id).toBe(a.data.user_message.id);

    const list = await app.request(
      `/v1/chats/${sessionId}/messages`,
      { headers: { Cookie: cookie } },
      env,
    );
    const listed = (await list.json()) as { data: { messages: unknown[] } };
    expect(listed.data.messages).toHaveLength(2);
  });

  it('B-draft build-crew creates private My Crew without wallet touch', async () => {
    const cookie = await cookieFor(db, env);
    const beforeWallet = await walletSnapshot(db, 'test-user-1');
    const beforeLedger = await ledgerCount(db, 'test-user-1');

    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Build a custom drone flight log montage with voiceover',
          client_message_id: 'local-draft-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const build = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(build.status).toBe(201);
    const body = (await build.json()) as {
      data: {
        crew_id: string;
        crew: {
          id: string;
          visibility: string;
          status: string;
          steps: Array<{ worker_ref: string; role_label?: string }>;
        };
        session: { crew_ref: string | null };
      };
    };

    expect(body.data.crew_id).toMatch(/^crew_/);
    expect(body.data.crew.visibility).toBe('private');
    expect(body.data.crew.status).toBe('draft');
    expect(body.data.crew.steps.length).toBeGreaterThan(0);
    expect(body.data.crew.steps[0]?.worker_ref).toMatch(/^wkr_[a-f0-9]{24}$/);
    expect(body.data.session.crew_ref).toBe(body.data.crew_id);
    expect(JSON.stringify(body.data)).not.toMatch(/deepseek|gemini|openrouter|seedance/i);

    const getCrew = await app.request(
      `/v1/my-crews/${body.data.crew_id}`,
      { headers: { Cookie: cookie } },
      env,
    );
    expect(getCrew.status).toBe(200);

    const afterWallet = await walletSnapshot(db, 'test-user-1');
    const afterLedger = await ledgerCount(db, 'test-user-1');
    expect(afterWallet).toEqual(beforeWallet);
    expect(afterLedger).toBe(beforeLedger);
  });

  it('build-crew succeeds for PDF promo plan using document assembler', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '帮我做一个关于btai.work的推广计划，最后下载成PDF',
          client_message_id: 'local-pdf-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: { id: string; messages?: Array<{ planner_result?: { kind: string } }> };
    };
    const sessionId = created.data.id;

    // Confirm readiness via style/scale grill then confirm — should auto-build.
    const confirmBody = await advanceBriefToCrewPlan(sessionId, cookie, env, 'local-pdf');
    // Successful path surfaces crew_plan (auto-build), not endless only-text CTA.
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    expect(confirmBody.session.crew_ref).toMatch(/^crew_/);
    expect((confirmBody.planner_result.steps ?? []).length).toBeGreaterThanOrEqual(2);

    // Fallback button must also succeed (not opaque 400).
    const build = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: '推广计划 PDF — writer then document assembler',
        }),
      },
      env,
    );
    expect(build.status).toBe(201);
    const body = (await build.json()) as {
      data: { crew: { steps: Array<{ role_label?: string }> }; code?: string };
      code?: string;
      message?: string;
    };
    expect(body.code).toBeUndefined();
    expect(body.data.crew.steps.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(body.data.crew.steps)).toMatch(/組裝|Assembler|assembl/i);
  });

  it('keeps exact illustrated recipe intent through scale Grill, confirm, and 3-step build', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '做一份食谱, 点样煮糖醋排骨. 要图文并茂, 最后生成 PDF文件.',
          client_message_id: 'illustrated-recipe-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        brief: {
          goals: { text: boolean; image: boolean; document: boolean };
          scale: string | null;
        };
        messages: Array<{
          role: string;
          planner_result?: {
            kind: string;
            brief_field?: string;
            recommendation?: string;
            options?: Array<{ id: string; label: string }>;
            build_crew_cta?: boolean;
          } | null;
        }>;
      };
    };
    const first = created.data.messages.find((m) => m.role === 'assistant')?.planner_result;
    expect(created.data.brief.goals).toMatchObject({
      text: true,
      image: true,
      document: true,
    });
    expect(created.data.brief.scale).toBeNull();
    expect(first?.kind).toBe('need_clarification');
    expect(['scale', 'style_media']).toContain(first?.brief_field);
    expect(first?.recommendation).not.toMatch(/1500|无需插图|無需插圖/);
    expect(first?.build_crew_cta).toBe(false);

    let sessionIdForScale = created.data.id;
    if (first?.brief_field === 'style_media') {
      const styleOpt =
        first.options?.find((o) => o.id === 'clean' || o.id === 'illustrated') ??
        first.options?.[0];
      const style = await app.request(
        `/v1/chats/${created.data.id}/messages`,
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: styleOpt?.label ?? '清晰写实',
            choice_id: styleOpt?.id ?? 'clean',
            choice_label: styleOpt?.label ?? '清晰写实',
            client_message_id: 'illustrated-recipe-style',
          }),
        },
        env,
      );
      expect(style.status).toBe(201);
      const styled = (await style.json()) as {
        data: { planner_result?: { brief_field?: string; options?: Array<{ id: string; label: string }> } };
      };
      if (styled.data.planner_result?.brief_field === 'style_media') {
        const visual =
          styled.data.planner_result.options?.find((o) => o.id === 'clean') ??
          styled.data.planner_result.options?.[0];
        const style2 = await app.request(
          `/v1/chats/${created.data.id}/messages`,
          {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: visual?.label ?? '清晰写实',
              choice_id: visual?.id ?? 'clean',
              choice_label: visual?.label ?? '清晰写实',
              client_message_id: 'illustrated-recipe-style-2',
            }),
          },
          env,
        );
        expect(style2.status).toBe(201);
      }
    }

    const scale = await app.request(
      `/v1/chats/${sessionIdForScale}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '中（约 1500–2500 字／3–5 张图）',
          choice_id: 'medium',
          choice_label: '中（约 1500–2500 字／3–5 张图）',
          client_message_id: 'illustrated-recipe-scale',
        }),
      },
      env,
    );
    expect(scale.status).toBe(201);
    const scaled = (await scale.json()) as {
      data: {
        planner_result: {
          kind: string;
          brief_field?: string;
          recommendation?: string;
          build_crew_cta?: boolean;
        };
      };
    };
    expect(scaled.data.planner_result.kind).toBe('no_match');
    expect(scaled.data.planner_result.build_crew_cta).toBe(true);
    expect(JSON.stringify(scaled.data.planner_result)).toMatch(/插图|图文|清晰写实|"image":true/i);

    const build = await app.request(
      `/v1/chats/${created.data.id}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(build.status).toBe(201);
    const confirmed = (await build.json()) as {
      data: {
        crew_id: string;
        assistant_message: {
          planner_result: {
            kind: string;
            build_crew_cta?: boolean;
            estimated_credits?: number;
            steps?: Array<{ role_label?: string }>;
          };
        };
        session: {
          crew_ref: string | null;
          run_context?: { last_quote_id?: string } | null;
        };
      };
    };
    const plan = confirmed.data.assistant_message.planner_result;
    expect(plan.kind).toBe('crew_plan');
    expect(plan.build_crew_cta).toBeFalsy();
    expect(confirmed.data.session.crew_ref).toMatch(/^crew_/);
    expect(
      typeof plan.estimated_credits === 'number' ||
        Boolean(confirmed.data.session.run_context?.last_quote_id),
    ).toBeTruthy();
    const steps = plan.steps ?? [];
    expect(steps).toHaveLength(3);
    expect(steps[0]?.role_label).toMatch(/作家|文員|文员|writer/i);
    expect(steps[1]?.role_label).toMatch(/设计|設計|designer|插圖|插图/i);
    expect(steps[2]?.role_label).toMatch(/组装|組裝|assembler/i);
  });

  it('surfaces an honest capability Grill when illustrated PDF designer is unhealthy', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '做一份食谱，讲解糖醋排骨，要图文并茂，最后生成 PDF 文件。',
          client_message_id: 'illustrated-gap-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const createdGap = (await create.json()) as {
      data: {
        id: string;
        messages: Array<{
          role: string;
          planner_result?: { brief_field?: string };
        }>;
      };
    };
    const sessionId = createdGap.data.id;
    const gapFirst = createdGap.data.messages.find((m) => m.role === 'assistant')?.planner_result;
    if (gapFirst?.brief_field === 'style_media') {
      const gapOpts = createdGap.data.messages.find((m) => m.role === 'assistant')
        ?.planner_result;
      const styleOpt =
        (gapOpts as { options?: Array<{ id: string; label: string }> } | undefined)?.options?.find(
          (o) => o.id === 'clean' || o.id === 'illustrated',
        ) ??
        (gapOpts as { options?: Array<{ id: string; label: string }> } | undefined)?.options?.[0];
      const style = await app.request(
        `/v1/chats/${sessionId}/messages`,
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: styleOpt?.label ?? '清晰写实',
            choice_id: styleOpt?.id ?? 'clean',
            choice_label: styleOpt?.label ?? '清晰写实',
            client_message_id: 'illustrated-gap-style',
          }),
        },
        env,
      );
      expect(style.status).toBe(201);
      const styled = (await style.json()) as {
        data: { planner_result?: { brief_field?: string; options?: Array<{ id: string; label: string }> } };
      };
      if (styled.data.planner_result?.brief_field === 'style_media') {
        const visual =
          styled.data.planner_result.options?.find((o) => o.id === 'clean') ??
          styled.data.planner_result.options?.[0];
        const style2 = await app.request(
          `/v1/chats/${sessionId}/messages`,
          {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: visual?.label ?? '清晰写实',
              choice_id: visual?.id ?? 'clean',
              choice_label: visual?.label ?? '清晰写实',
              client_message_id: 'illustrated-gap-style-2',
            }),
          },
          env,
        );
        expect(style2.status).toBe(201);
      }
    }

    const scale = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '中（约 1500–2500 字／3–5 张图）',
          choice_id: 'medium',
          choice_label: '中（约 1500–2500 字／3–5 张图）',
          client_message_id: 'illustrated-gap-scale',
        }),
      },
      env,
    );
    expect(scale.status).toBe(201);
    const scaledBody = (await scale.json()) as {
      data: { planner_result: { kind: string; build_crew_cta?: boolean } };
    };
    expect(scaledBody.data.planner_result.kind).toBe('no_match');
    expect(scaledBody.data.planner_result.build_crew_cta).toBe(true);

    openDesignerCircuit(env);
    const build = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(build.status).toBe(400);
    const err = (await build.json()) as {
      code: string;
      message: string;
      details?: { draft_kind?: string; questions?: string[] };
    };
    expect(err.code).toBe('NEED_CLARIFICATION');
    expect(err.message).toMatch(/插圖|影像設計師|设计师/i);
    expect(err.details?.draft_kind).toBe('need_clarification');
    expect(err.message).not.toMatch(/deepseek|gemini|openrouter|runware/i);

    const detail = await app.request(
      `/v1/chats/${sessionId}`,
      { headers: { Cookie: cookie } },
      env,
    );
    const body = (await detail.json()) as {
      data: { crew_ref: string | null };
    };
    expect(body.data.crew_ref).toBeNull();
  });

  it('follow-up chat PATCHes existing My Crew (same crew_id, no new crew)', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '画一张赛博朋克风格的城市夜景壁纸',
          client_message_id: 'local-t2i-1',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        crew_ref: string | null;
        messages: Array<{
          role: string;
          planner_result: {
            kind: string;
            crew_id?: string;
            steps?: Array<{ prompt?: string }>;
          } | null;
        }>;
      };
    };
    expect(created.data.crew_ref).toBeNull();
    const firstPlanner = created.data.messages.find((m) => m.role === 'assistant')?.planner_result;
    expect(['need_clarification', 'no_match']).toContain(firstPlanner?.kind);
    if (firstPlanner?.kind === 'no_match') {
      expect(firstPlanner.build_crew_cta).toBe(true);
    }

    const confirmBody = await advanceBriefToCrewPlan(created.data.id, cookie, env, 'local-t2i');
    const crewId = confirmBody.session.crew_ref;
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    expect(crewId).toMatch(/^crew_/);

    const crewCountBefore = await db
      .prepare(`SELECT COUNT(*) AS n FROM crews WHERE owner_user_id = ?`)
      .bind('test-user-1')
      .first<{ n: number }>();

    const follow = await app.request(
      `/v1/chats/${created.data.id}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '改成水墨画风格，黑白为主，加入飞鸟',
          client_message_id: 'local-t2i-edit-1',
        }),
      },
      env,
    );
    expect(follow.status).toBe(201);
    const body = (await follow.json()) as {
      data: {
        planner_result: {
          kind: string;
          crew_id?: string;
          steps?: Array<{ prompt?: string }>;
        };
        session: { crew_ref: string | null };
        crew?: { id: string };
      };
    };

    expect(body.data.planner_result.kind).toBe('crew_plan');
    expect(body.data.planner_result.crew_id).toBe(crewId);
    expect(body.data.session.crew_ref).toBe(crewId);
    expect(body.data.crew?.id).toBe(crewId);

    const crewCountAfter = await db
      .prepare(`SELECT COUNT(*) AS n FROM crews WHERE owner_user_id = ?`)
      .bind('test-user-1')
      .first<{ n: number }>();
    expect(Number(crewCountAfter?.n ?? 0)).toBe(Number(crewCountBefore?.n ?? 0));

    const promptBlob = JSON.stringify(body.data.planner_result.steps ?? []);
    // Consumer response must not leak WorkerInstruction internals.
    expect(promptBlob).not.toMatch(/CONSTRAINTS|USER_DATA|ACCEPTANCE|Planner refinement/i);
    expect(body.data.planner_result.steps?.[0]?.prompt).toBeUndefined();
    expect(body.data.planner_result.steps?.[0]?.display_summary).toBeTruthy();
    // Follow-up edit is still reflected on the persisted My Crew (execution prompt).
    expect(body.data.crew?.id).toBe(crewId);
    const crewSteps = (body.data.crew as { steps?: Array<{ prompt?: string }> } | undefined)?.steps;
    expect(JSON.stringify(crewSteps ?? [])).toMatch(/水墨|飞鸟|改成/i);
  });

  it('B-draft returns NEED_CLARIFICATION Grill for capability gap with alternatives', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'I need quantum teleportation of my footage across galaxies',
          client_message_id: 'local-gap-1',
        }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const build = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: 'quantum teleport invented-tool across galaxies',
        }),
      },
      env,
    );
    expect(build.status).toBe(400);
    const err = (await build.json()) as { code: string; message: string };
    // Honest gap → Grill alternatives (not silent invent / not raw provider ids).
    expect(['NEED_CLARIFICATION', 'CREW_DRAFT_UNAVAILABLE']).toContain(err.code);
    expect(err.message).not.toMatch(/deepseek|gemini|openrouter|runware|seedream/i);
  });

  it('projects Task Contract safely on chat detail and validates Receipt server-side', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Contract projection' }),
      },
      env,
    );
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;
    const provisional = createDocumentProposalContract({
      objective: 'Create an editable launch proposal',
      locale: 'en',
      mustInclude: ['Timeline'],
    });

    await db
      .prepare(`UPDATE chat_sessions SET run_context_json = ? WHERE id = ?`)
      .bind(
        JSON.stringify({
          version: 1,
          checkpoints: [],
          step_summaries: [],
          task_contract_lite: provisional,
        }),
        sessionId,
      )
      .run();

    const unconfirmedResponse = await app.request(
      `/v1/chats/${sessionId}`,
      { headers: { Cookie: cookie } },
      env,
    );
    const unconfirmed = (await unconfirmedResponse.json()) as {
      data: Record<string, unknown> & {
        task_contract: { confirmation_status: string };
        run_context: Record<string, unknown> | null;
      };
    };
    expect(unconfirmed.data.task_contract.confirmation_status).toBe('unconfirmed');
    expect(unconfirmed.data.run_context).toBeNull();
    expect(JSON.stringify(unconfirmed.data.task_contract)).not.toMatch(
      /authority|contract_hash|source_ref|provider|model/i,
    );

    const boundHash = await hashTaskContract(provisional);
    const action = createExplicitConfirmationAction({
      kind: 'build_crew_cta',
      session_id: sessionId,
      turn_id: 'build_crew_cta:test',
      contract_hash: boundHash,
    });
    const confirmed = await elevateContractWithExplicitUserConfirmation(provisional, {
      action,
      session_id: sessionId,
      turn_id: 'build_crew_cta:test',
      expected_kind: 'build_crew_cta',
    });
    const receipt = await issueConfirmationReceipt({
      contract: confirmed,
      scope: 'requirement',
      explicitConfirmation: action,
      session_id: sessionId,
      turn_id: 'build_crew_cta:test',
      action_bound_contract_hash: boundHash,
      expected_kind: 'build_crew_cta',
    });
    await db
      .prepare(`UPDATE chat_sessions SET run_context_json = ? WHERE id = ?`)
      .bind(
        JSON.stringify({
          version: 1,
          checkpoints: [],
          step_summaries: [],
          task_contract_lite: confirmed,
          confirmation_receipt: receipt,
        }),
        sessionId,
      )
      .run();

    const confirmedResponse = await app.request(
      `/v1/chats/${sessionId}`,
      { headers: { Cookie: cookie } },
      env,
    );
    const confirmedBody = (await confirmedResponse.json()) as {
      data: {
        task_contract: { confirmation_status: string };
        run_context: Record<string, unknown> | null;
      };
    };
    expect(confirmedBody.data.task_contract.confirmation_status).toBe('confirmed');
    expect(JSON.stringify(confirmedBody.data)).not.toContain('contract_hash');
  });

  it('lists sessions with additive output type fields without N+1 leaks', async () => {
    const cookie = await cookieFor(db, env);
    const now = new Date().toISOString();
    db.sqlite.run(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES ('test-user-2', 'other@example.com', 'Other', 'user', 'active', ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES ('test-user-2', 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES ('test-user-2', 1000, 0, 1, ?)`,
      [now],
    );
    const otherCookie = await cookieFor(db, env, 'test-user-2');

    const pdfCreate = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'PDF brief session' }),
      },
      env,
    );
    expect(pdfCreate.status).toBe(201);
    const pdfId = ((await pdfCreate.json()) as { data: { id: string } }).data.id;

    await db
      .prepare(
        `UPDATE chat_sessions
         SET brief_json = ?, run_context_json = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        JSON.stringify({
          version: 2,
          deliverable: 'pdf',
          deliverables: ['pdf'],
          goals: {
            research: false,
            text: true,
            image: false,
            video: false,
            document: true,
            transform: false,
          },
          content_topic: 'report',
          style_media: null,
          scale: null,
          constraints: {},
          confirmed: true,
        }),
        JSON.stringify({
          version: 1,
          checkpoints: [
            {
              step_order: 1,
              worker_ref: 'writer.mid',
              artifact_id: 'art_md',
              mime: 'text/markdown',
            },
            {
              step_order: 2,
              worker_ref: 'document_assembler',
              artifact_id: 'art_pdf',
              mime: 'application/pdf',
            },
          ],
          step_summaries: [],
        }),
        new Date().toISOString(),
        pdfId,
      )
      .run();

    const videoCreate = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Video brief session' }),
      },
      env,
    );
    const videoId = ((await videoCreate.json()) as { data: { id: string } }).data.id;
    await db
      .prepare(`UPDATE chat_sessions SET brief_json = ? WHERE id = ?`)
      .bind(
        JSON.stringify({
          version: 2,
          deliverable: 'video',
          deliverables: ['video'],
          goals: {
            research: false,
            text: false,
            image: false,
            video: true,
            document: false,
            transform: false,
          },
          content_topic: 'snow',
          style_media: null,
          scale: null,
          constraints: {},
          confirmed: true,
        }),
        videoId,
      )
      .run();

    const bareCreate = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Bare session' }),
      },
      env,
    );
    const bareId = ((await bareCreate.json()) as { data: { id: string } }).data.id;

    const foreign = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: otherCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Other owner' }),
      },
      env,
    );
    expect(foreign.status).toBe(201);
    const foreignId = ((await foreign.json()) as { data: { id: string } }).data.id;

    const list = await app.request('/v1/chats', { headers: { Cookie: cookie } }, env);
    expect(list.status).toBe(200);
    const body = (await list.json()) as {
      data: {
        sessions: Array<{
          id: string;
          output_mime_type?: string | null;
          expected_output_type?: string | null;
        }>;
      };
    };

    const byId = new Map(body.data.sessions.map((s) => [s.id, s]));
    expect(byId.has(pdfId)).toBe(true);
    expect(byId.get(pdfId)?.output_mime_type).toBe('application/pdf');
    expect(byId.get(pdfId)?.expected_output_type).toBe('pdf');
    expect(byId.get(videoId)?.expected_output_type).toMatch(/video|mp4/);
    expect(byId.get(bareId)?.output_mime_type ?? null).toBeNull();
    expect(byId.get(bareId)?.expected_output_type ?? null).toBeNull();
    expect(byId.has(foreignId)).toBe(false);

    // Ownership: consumer list must not leak other users; no model provider strings.
    expect(JSON.stringify(body.data.sessions)).not.toMatch(/deepseek|openrouter|runware|gemini/i);
  });
});
