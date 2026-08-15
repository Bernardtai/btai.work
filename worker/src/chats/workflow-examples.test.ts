import { maybeDeterministicDraftOverride, wantsPdfDeliverable, wantsT2iDeliverable, wantsI2vDeliverable } from '../planner/test-fixtures/keyword-intent';
/**
 * Golden workflow examples for Assistant create-crew.
 * Example A: Chinese btai.work promo plan → PDF (auto-create, no 400).
 * Example B: Shark boat image→video ≤5s 480p (runtime_ready animator).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../app';
import type { Env } from '../env';
import { opaqueWorkerRef } from '../catalog/projection';
import { loadSeedCatalog } from '../catalog/seed';
import {
  buildDeterministicI2vCrewPlan,
  buildDeterministicPdfCrewPlan,
  buildDeterministicPdfCrewPlanResult,
  buildDeterministicT2iCrewPlan,
} from '../planner/deterministic-draft';
import { isCrewConfirmText } from '../planner/confirm-text';
import { listPlannerWorkerContext } from '../planner/worker-context';
import { createTestDatabase, seedAuthSession } from '../test/sqlite-db';

const EXAMPLE_A_USER = `帮我写一份btai.work嘅推广计划, 我想下载成为pdf. 整个计划里面会包括怎样推广那些市场市场定位等等.. btai.work 现在还未上线, 就是现在我们用的这个平台.`;

const EXAMPLE_B_USER = `Create a short video: shark attacking the boat, people go from happy to fear. Source image design/snow/IMG20260717095318.jpg. Duration under 5 seconds at about 480p.`;

const EXAMPLE_C_USER = '水墨武侠风关羽张飞打斗壁纸';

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
    OPENROUTER_API_KEY: 'test-openrouter-key',
    DB: db,
    KV: {
      async get() {
        return null;
      },
      async put() {},
      async delete() {} } as KVNamespace,
    ASSETS: {} as R2Bucket };
}

async function cookieFor(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  env: Env,
  userId = 'test-user-1',
) {
  const session = await seedAuthSession(db, env, userId);
  return `${env.AUTH_COOKIE_NAME}=${session.token}`;
}

async function seedReadyImage(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  id: string,
) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (
         id, user_id, object_key, mime_type, byte_size, status, created_at, ready_at
       ) VALUES (?, 'test-user-1', ?, 'image/jpeg', 12, 'ready', ?, ?)`,
    )
    .bind(id, `uploads/${id}.jpg`, now, now)
    .run();
}

/** Answer pending style/scale grills, then confirm — mirrors one-question-per-turn UX. */
async function advanceBriefToCrewPlan(
  sessionId: string,
  cookie: string,
  env: Env,
  idPrefix: string,
): Promise<{
  planner_result: {
    kind: string;
    crew_id?: string;
    steps?: unknown[];
    build_crew_cta?: boolean;
    question?: string;
  };
  session: { crew_ref: string | null };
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
            build_crew_cta?: boolean;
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
        session: { crew_ref: pr.crew_id ?? null } };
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
      const res = await app.request(
        `/v1/chats/${sessionId}/messages`,
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: '準備好了，開始建立 Crew',
            choice_id: 'confirm',
            choice_label: '準備好了，開始建立',
            client_message_id: `${idPrefix}-confirm-${i}` }) },
        env,
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as {
        data: {
          planner_result: {
            kind: string;
            build_crew_cta?: boolean;
            crew_id?: string;
            steps?: unknown[];
            question?: string;
          };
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
      choice =
        pr.options?.find((o) => o.id === 'confirm_downgrade_no_images' || o.id === 'plain') ??
        pr.options?.find((o) => o.id === 'illustrated') ??
        choice;
      // Legacy text-only is intentionally a no-op; map to explicit downgrade for fixtures.
      if (choice?.id === 'text-only' || choice?.id === 'text_only') {
        choice = { id: 'confirm_downgrade_no_images', label: choice.label };
      }
    } else if (field === 'scale') {
      choice = pr.options?.find((o) => o.id === 'medium' || o.id === '5s' || o.id === '1') ?? choice;
    } else if (field === 'research_kind') {
      choice = pr.options?.find((o) => o.id === 'market') ?? choice;
    } else if (field === 'source_asset') {
      return {
        planner_result: pr,
        session: { crew_ref: null },
      };
    }
    if (!choice) {
      throw new Error(`no options for ${field}: ${JSON.stringify(pr)}`);
    }

    const res = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: choice.label,
          choice_id: choice.id,
          choice_label: choice.label,
          client_message_id: `${idPrefix}-${field}-${i}` }) },
      env,
    );
    expect(res.status).toBe(201);
  }
  throw new Error('brief grill exceeded');
}

/** Scripted OpenRouter planner: grill once, then ready; draft uses allowlist refs. */
function stubOpenRouterWorkflowPlanner() {
  const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      messages?: Array<{ role: string; content: string }>;
    };
    const messages = body.messages ?? [];
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    const userText =
      [...messages]
        .reverse()
        .find((m) => m.role === 'user' && !m.content.includes('invalid'))
        ?.content ?? '';
    const lowered = userText.toLowerCase();

    let content: Record<string, unknown>;

    if (/crew drafter|WORKERS_ALLOWLIST|draft a my crew/i.test(system + userText)) {
      // Simulate bad LLM that wrongly claims gap — product must override.
      if (/refuse|only markdown|不能.*pdf|无法.*插图/i.test(userText)) {
        content = {
          kind: 'capability_gap',
          message: 'Workers can only output Markdown/TXT, not illustrated PDF.' };
      } else {
        const refs = [...system.matchAll(/"worker_ref":"(wkr_[a-f0-9]{24})"/g)].map(
          (m) => m[1]!,
        );
        const roles = [...system.matchAll(/"role_title":"([^"]+)"/g)].map((m) => m[1]!);
        if (refs.length === 0) {
          content = {
            kind: 'capability_gap',
            message: 'No published workers are available to draft a crew right now.' };
        } else if (wantsI2vDeliverable(userText)) {
          const animIdx = roles.findIndex((r) => /animat|動畫|动画/i.test(r));
          const idx = animIdx >= 0 ? animIdx : 0;
          content = {
            kind: 'crew_plan',
            title: 'Shark boat I2V crew',
            summary: 'Animator I2V ≤5s 480p',
            steps: [
              {
                worker_ref: refs[idx],
                role_label: roles[idx] ?? 'Animator',
                prompt: 'Shark attacks boat; people happy→fear; ≤5s 480p.',
                reads: ['user_input'],
                writes: ['step_1_output'],
              },
            ],
          };
        } else if (wantsT2iDeliverable(userText)) {
          // Simulate bad LLM that wrongly picks animator for wallpaper — product must override.
          const animIdx = roles.findIndex((r) => /animat|動畫|动画/i.test(r));
          if (animIdx >= 0) {
            content = {
              kind: 'crew_plan',
              title: 'Wrong I2V for wallpaper',
              summary: 'Should be overridden to T2I',
              steps: [
                {
                  worker_ref: refs[animIdx],
                  role_label: roles[animIdx] ?? 'Animator',
                  prompt: 'Animate wallpaper',
                  reads: ['user_input'],
                  writes: ['step_1_output'],
                  expected_output: 'video',
                },
              ],
            };
          } else {
            content = {
              kind: 'capability_gap',
              message: 'No SD/Midjourney-style image worker available.',
            };
          }
        } else if (wantsPdfDeliverable(userText)) {
          const assemblerIdx = roles.findIndex((r) => /組裝|assembl/i.test(r));
          const writerIdx = roles.findIndex((r) =>
            /作家|writer|文員|文员|clerk|研究|research/i.test(r),
          );
          const wIdx = writerIdx >= 0 ? writerIdx : 0;
          const aIdx = assemblerIdx >= 0 ? assemblerIdx : Math.min(1, refs.length - 1);
          content = {
            kind: 'crew_plan',
            title: 'Promo PDF crew',
            summary: 'Writer then document assembler',
            steps: [
              {
                worker_ref: refs[wIdx],
                role_label: roles[wIdx] ?? 'Writer',
                prompt: 'Draft promo plan markdown',
                reads: ['user_input'],
                writes: ['step_1_output'],
              },
              {
                worker_ref: refs[aIdx],
                role_label: roles[aIdx] ?? 'Assembler',
                prompt: 'Assemble PDF',
                reads: ['step_1_output'],
                writes: ['step_2_output'],
              },
            ],
          };
        } else {
          content = {
            kind: 'draft',
            title: 'Custom crew',
            description: 'generic',
            steps: [
              {
                worker_ref: refs[0],
                role_label: roles[0] ?? 'Worker',
                prompt: 'Do the work',
                reads: ['user_input'],
                writes: ['step_1_output'] },
            ] };
        }
      }
    } else if (isCrewConfirmText(userText)) {
      content = {
        kind: 'no_match',
        summary: 'Ready to draft a private My Crew.',
        build_crew_cta: true,
        brief: { confirmed: true } };
    } else if (userText.length < 8 || /^(hi|hello|hey)\b/i.test(lowered)) {
      content = {
        kind: 'need_clarification',
        question: '需要什么产出？',
        recommendation: '推广计划 PDF 是不错的起点。',
        options: [
          { id: 'pdf', label: 'PDF 计划' },
          { id: 'video', label: '短视频' },
        ],
        questions: ['需要什么产出？'],
        build_crew_cta: false };
    } else {
      // P0: grill first — never auto-ready on long first message.
      // Attach typed brief patch from fixture helpers (test mock only — not production routing).
      const briefPatch = wantsI2vDeliverable(userText)
        ? {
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
            content_topic: userText.slice(0, 200),
            style_media: 'photo-to-video',
            scale: '≤5s 480p',
          }
        : wantsT2iDeliverable(userText)
          ? {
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
              content_topic: userText.slice(0, 200),
              style_media: 'wallpaper',
              scale: '1 image',
            }
          : wantsPdfDeliverable(userText)
            ? {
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
                content_topic: userText.slice(0, 200),
                style_media: 'plain',
              }
            : undefined;
      content = {
        kind: 'need_clarification',
        question: '以上需求是否正确？点「建立 Crew」后我再起草。',
        recommendation: '点「建立 Crew」后再起草',
        options: [{ id: 'confirm', label: '建立 Crew' }],
        questions: ['以上需求是否正确？点「建立 Crew」后我再起草。'],
        brief_field: 'confirm',
        build_crew_cta: false,
        ...(briefPatch ? { brief: briefPatch } : {}),
      };
    }

    return new Response(
      JSON.stringify({
        id: 'gen-workflow',
        model: 'deepseek/deepseek-v4-flash-0731',
        choices: [{ message: { content: JSON.stringify(content) } }],
        usage: { prompt_tokens: 10, completion_tokens: 40 } }),
      { status: 200 },
    );
  });
  vi.stubGlobal('fetch', fetchImpl);
  return fetchImpl;
}

describe('deterministic draft helpers', () => {
  it('detects Example A PDF, B I2V, and C T2I intents', () => {
    expect(wantsPdfDeliverable(EXAMPLE_A_USER)).toBe(true);
    expect(wantsI2vDeliverable(EXAMPLE_B_USER)).toBe(true);
    expect(wantsT2iDeliverable(EXAMPLE_C_USER)).toBe(true);
    expect(wantsPdfDeliverable(EXAMPLE_C_USER)).toBe(false);
    expect(isCrewConfirmText('準備好了，開始建立 Crew')).toBe(true);
  });

  it('builds PDF, I2V, and T2I plans from seed allowlist shapes', async () => {
    const catalog = loadSeedCatalog();
    const allowlist = [];
    for (const w of catalog.workers) {
      if (w.runtime_ready !== true) continue;
      allowlist.push({
        worker_ref: await opaqueWorkerRef(w.id),
        role_title: w.role_title || w.display_name || w.id,
        tier: w.tier,
        search_tags: w.search_tags,
        input_modalities: w.input_modalities,
        output_modalities: w.output_modalities,
        io_contract: w.io_contract,
        abilities: w.abilities ?? {},
        description: w.description,
      });
    }

    const pdf = buildDeterministicPdfCrewPlan(EXAMPLE_A_USER, allowlist, {
      includeIllustrations: false,
    });
    expect(pdf).toBeTruthy();
    expect(pdf!.steps.length).toBeGreaterThanOrEqual(2);
    expect(pdf!.steps.some((s) => /pdf|組裝|assembl/i.test(s.prompt + (s.role_label ?? '')))).toBe(
      true,
    );

    const i2v = buildDeterministicI2vCrewPlan(EXAMPLE_B_USER, allowlist);
    expect(i2v).toBeTruthy();
    expect(i2v!.steps).toHaveLength(1);
    expect(i2v!.steps[0]?.expected_output).toBe('video');

    const t2i = buildDeterministicT2iCrewPlan(EXAMPLE_C_USER, allowlist);
    expect(t2i).toBeTruthy();
    expect(t2i!.steps[0]?.expected_output).toBe('image');

    const pdfResult = buildDeterministicPdfCrewPlanResult(EXAMPLE_A_USER, allowlist, {
      includeIllustrations: false,
    });
    expect(pdfResult.ok ? 'crew_plan' : pdfResult.kind).toBe('crew_plan');

    const overridden = maybeDeterministicDraftOverride(EXAMPLE_A_USER, allowlist, {
      kind: 'capability_gap',
      message: 'nope',
    });
    expect(overridden.kind).toBe('crew_plan');

    const wallpaperFix = maybeDeterministicDraftOverride(EXAMPLE_C_USER, allowlist, {
      kind: 'capability_gap',
      message: 'nope',
    });
    expect(wallpaperFix.kind).toBe('crew_plan');
  });
});

describe('Workflow Example A — promo plan PDF', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createEnv(db);
    stubOpenRouterWorkflowPlanner();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates My Crew with document_assembler only after confirm (no first-turn auto-build)', async () => {
    const cookie = await cookieFor(db, env);
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test' });
    expect(allowlist.length).toBeGreaterThan(0);
    expect(
      allowlist.some(
        (w) =>
          (w.output_modalities ?? []).includes('document') ||
          (w.io_contract?.output_mimes ?? []).includes('application/pdf'),
      ),
    ).toBe(true);

    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: EXAMPLE_A_USER,
          client_message_id: 'wf-a-1' }) },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        crew_ref: string | null;
        messages: Array<{
          role: string;
          planner_result?: { kind: string; steps?: unknown[] };
        }>;
      };
    };
    const sessionId = created.data.id;

    // P0: first turn must grill or ready CTA — never crew_plan yet.
    expect(created.data.crew_ref).toBeNull();
    const firstKindA = created.data.messages.find((m) => m.role === 'assistant')?.planner_result
      ?.kind;
    expect(['need_clarification', 'no_match']).toContain(firstKindA);

    const confirmBody = await advanceBriefToCrewPlan(sessionId, cookie, env, 'wf-a');
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    expect(confirmBody.session.crew_ref).toMatch(/^crew_/);
    expect((confirmBody.planner_result.steps ?? []).length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(confirmBody.planner_result.steps)).toMatch(
      /組裝|Assembler|assembl/i,
    );

    const crewRef = confirmBody.session.crew_ref;

    // build-crew must not 400 (idempotent re-draft ok as 201).
    const build = await app.request(
      `/v1/chats/${sessionId}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: EXAMPLE_A_USER }) },
      env,
    );
    if (build.status !== 201) {
      const errBody = await build.json();
      // eslint-disable-next-line no-console
      console.error('build-crew failed', build.status, errBody);
    }
    expect(build.status).toBe(201);
    const buildBody = (await build.json()) as {
      data: { crew: { steps: Array<{ role_label?: string; worker_ref: string }> } };
      code?: string;
    };
    expect(buildBody.code).toBeUndefined();
    expect(buildBody.data.crew.steps.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(buildBody.data.crew.steps)).toMatch(/組裝|Assembler|assembl|格式/i);

    const allowRefs = new Set(allowlist.map((w) => w.worker_ref));
    for (const step of buildBody.data.crew.steps) {
      expect(allowRefs.has(step.worker_ref)).toBe(true);
    }
    expect(crewRef).toMatch(/^crew_/);
  });
});

describe('Workflow Example B — shark boat I2V', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createEnv(db);
    stubOpenRouterWorkflowPlanner();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates I2V My Crew with runtime_ready animator after confirm', async () => {
    const cookie = await cookieFor(db, env);
    const assetId = 'asset-workflow-i2v';
    await seedReadyImage(db, assetId);
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test' });
    const hasVideo = allowlist.some(
      (w) =>
        (w.output_modalities ?? []).includes('video') ||
        /animat|動畫|动画/i.test(w.role_title),
    );
    expect(hasVideo).toBe(true);

    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: EXAMPLE_B_USER,
          asset_ids: [assetId],
          client_message_id: 'wf-b-1' }) },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        crew_ref: string | null;
        messages: Array<{
          role: string;
          planner_result?: { kind: string; steps?: Array<{ role_label?: string }> };
        }>;
      };
    };

    expect(created.data.crew_ref).toBeNull();
    const firstKindB = created.data.messages.find((m) => m.role === 'assistant')?.planner_result
      ?.kind;
    expect(['need_clarification', 'no_match']).toContain(firstKindB);

    const confirmBody = await advanceBriefToCrewPlan(created.data.id, cookie, env, 'wf-b');
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    const crewRef = confirmBody.session.crew_ref;
    const steps = confirmBody.planner_result.steps ?? [];

    expect(crewRef).toMatch(/^crew_/);
    expect(steps.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(steps)).toMatch(/animat|動畫|动画|video|影片|视频/i);

    const build = await app.request(
      `/v1/chats/${created.data.id}/actions/build-crew`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: EXAMPLE_B_USER }),
      },
      env,
    );
    if (build.status !== 201) {
      const errBody = await build.json();
      // eslint-disable-next-line no-console
      console.error('Example B build-crew failed', build.status, errBody);
    }
    expect(build.status).toBe(201);
  });

  it('asks for a source image instead of creating an I2V Crew without one', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: EXAMPLE_B_USER,
          client_message_id: 'wf-b-missing-image',
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as { data: { id: string } };

    const pickVideo = await app.request(
      `/v1/chats/${created.data.id}/messages`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '短影片',
          choice_id: 'video',
          choice_label: '短影片',
          client_message_id: 'wf-b-missing-video',
        }),
      },
      env,
    );
    expect(pickVideo.status).toBe(201);
    const body = (await pickVideo.json()) as {
      data: {
        planner_result: { kind: string; brief_field?: string; question?: string };
        session: { crew_ref: string | null };
      };
    };
    expect(body.data.planner_result.kind).toBe('need_clarification');
    expect(body.data.planner_result.brief_field).toBe('source_asset');
    expect(body.data.planner_result.question).toMatch(/上傳|上传|upload/i);
    expect(body.data.session.crew_ref).toBeNull();
  });
});

describe('Workflow live OpenRouter (optional)', () => {
  const liveKey = process.env.OPENROUTER_API_KEY?.trim();

  it.skipIf(!(process.env.RUN_LIVE && liveKey))(
    'live Example A drafts when available or fails closed without guessing',
    async () => {
      const db = await createTestDatabase(true);
      const env = createEnv(db);
      env.OPENROUTER_API_KEY = liveKey;
      const cookie = await cookieFor(db, env);

      const create = await app.request(
        '/v1/chats',
        {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: EXAMPLE_A_USER,
            client_message_id: 'wf-live-a' }) },
        env,
      );
      expect(create.status).toBe(201);
      const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

      const body = await advanceBriefToCrewPlan(sessionId, cookie, env, 'wf-live-a');
      expect(['crew_plan', 'need_clarification', 'no_match']).toContain(
        body.planner_result.kind,
      );
      if (body.planner_result.kind === 'crew_plan') {
        expect(body.session.crew_ref).toMatch(/^crew_/);
      } else {
        expect(body.session.crew_ref).toBeNull();
      }
    },
    120_000,
  );
});

describe('Workflow Example C — T2I wallpaper', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createEnv(db);
    stubOpenRouterWorkflowPlanner();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates T2I My Crew with graphic_designer after confirm (no capability_gap CTA)', async () => {
    const cookie = await cookieFor(db, env);
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test' });
    const hasImage = allowlist.some(
      (w) =>
        (w.output_modalities ?? []).includes('image') ||
        /design|設計師|设计师/i.test(w.role_title),
    );
    expect(hasImage).toBe(true);

    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: EXAMPLE_C_USER,
          client_message_id: 'wf-c-1' }) },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        crew_ref: string | null;
        messages: Array<{
          role: string;
          planner_result?: {
            kind: string;
            build_crew_cta?: boolean;
            steps?: Array<{ role_label?: string; expected_output?: string }>;
          };
        }>;
      };
    };

    expect(created.data.crew_ref).toBeNull();
    const firstKindB = created.data.messages.find((m) => m.role === 'assistant')?.planner_result
      ?.kind;
    expect(['need_clarification', 'no_match']).toContain(firstKindB);

    const confirmBody = await advanceBriefToCrewPlan(created.data.id, cookie, env, 'wf-c');
    expect(confirmBody.planner_result.kind).toBe('crew_plan');
    expect(confirmBody.planner_result.build_crew_cta).not.toBe(true);
    expect(confirmBody.session.crew_ref).toMatch(/^crew_/);

    const steps = confirmBody.planner_result.steps ?? [];
    expect(steps.length).toBeGreaterThan(0);
    expect(JSON.stringify(steps)).toMatch(/設計|设计|Design|designer/i);
    expect(JSON.stringify(steps)).not.toMatch(/動畫|动画|Animat/i);
  });
});
