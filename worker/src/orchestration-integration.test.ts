import { extractBriefFromUserText } from './planner/test-fixtures/keyword-intent';
/**
 * Integration tests: real chat/task/service paths for orchestration repair follow-up.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import app from './app';
import { opaqueWorkerRef } from './catalog/projection';
import { createMyCrew } from './crews/service';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from './providers/registry';
import { getInlineTaskQueue, resetInlineTaskQueue } from './queue/inline';
import { processTaskQueueMessage } from './queue/consumer';
import { createQuote } from './quotes/service';
import { createTaskFromQuote, getTask } from './tasks/service';
import { createTestDatabase, createTestEnv, seedAuthSession } from './test/sqlite-db';
import {
  applyChoiceToBrief,
  emptyBrief,
  parseSessionBrief,
  serializeSessionBrief,
} from './planner/session-brief';
import {
  classifyChangeScope,
  earliestRebuildStep,
  emptyRunContext,
} from './chats/run-context';
import { persistChatRunContext } from './chats/persist-run-context';
import { encodePngRgba } from './skills/handlers/png-fit';
import { defaultSkillRunner } from './skills/index';
import { DOCX_MIME } from './skills/document-manifest';
import { buildDeterministicPdfCrewPlan } from './planner/deterministic-draft';
import { listPlannerWorkerContext } from './planner/worker-context';

describe('orchestration integration', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;

  beforeEach(async () => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key', MOCK_AI_PROVIDERS: '1' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    const auth = await seedAuthSession(db, env);
    authCookie = auth.cookie;
    vi.unstubAllGlobals();
  });

  it('BriefV2 dual-read/write keeps research+text+image+document non-exclusive', () => {
    const v1 = JSON.stringify({
      deliverable: 'pdf',
      content_topic: '螢光蛙技術研究',
      style_media: '含插圖',
      scale: '約五頁',
      confirmed: false });
    const upgraded = parseSessionBrief(v1);
    expect(upgraded.version).toBe(2);
    expect(upgraded.goals.document).toBe(true);
    expect(upgraded.goals.text).toBe(true);
    expect(upgraded.goals.image).toBe(true);

    let brief = extractBriefFromUserText(
      '請做螢光蛙研究報告，含插圖，輸出圖文 PDF 與 DOCX',
      emptyBrief(),
    );
    brief = extractBriefFromUserText('再加研究深度', brief);
    expect(brief.goals.research).toBe(true);
    expect(brief.goals.document).toBe(true);
    expect(brief.goals.image).toBe(true);
    expect(brief.goals.text).toBe(true);

    const choice = applyChoiceToBrief(brief, 'deliverable', 'docx', 'DOCX');
    expect(choice?.goals.document).toBe(true);
    expect(choice?.goals.image).toBe(true); // preserved across turn

    const stored = serializeSessionBrief(choice!);
    const roundTrip = parseSessionBrief(stored);
    expect(roundTrip.version).toBe(2);
    expect(roundTrip.goals.image).toBe(true);
    expect(roundTrip.deliverable).toBe('docx');
  });

  it('provider double failure still advances Grill (chat service path)', async () => {
    const noKeys = {
      ...env,
      OPENROUTER_API_KEY: undefined,
      RUNWARE_API_KEY: undefined };
    const create = await app.request(
      '/v1/chats',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: authCookie },
        body: JSON.stringify({
          message: '幫我做一份螢光蛙研究 PDF，含插圖',
        }),
      },
      noKeys,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        brief?: { goals?: { document?: boolean; image?: boolean } };
        messages?: Array<{
          role: string;
          planner_result?: {
            brief_field?: string;
            options?: Array<{ id: string; label: string }>;
          };
        }>;
      };
    };
    expect(created.data.id).toBeTruthy();

    const firstGrill = created.data.messages?.find((m) => m.role === 'assistant')?.planner_result;
    const firstOpt = firstGrill?.options?.[0];
    const choosePdf = await app.request(
      `/v1/chats/${created.data.id}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: authCookie },
        body: JSON.stringify({
          content: firstOpt?.label ?? 'PDF',
          choice_id: firstOpt?.id ?? 'pdf',
          choice_label: firstOpt?.label ?? 'PDF',
        }),
      },
      noKeys,
    );
    expect(choosePdf.status).toBe(201);
    const body = (await choosePdf.json()) as {
      data: {
        planner_result: { kind: string };
        session: { brief?: { version?: number; goals?: Record<string, boolean> } };
      };
    };
    expect(body.data.planner_result.kind).toBe('need_clarification');
    expect(body.data.session.brief?.version).toBe(2);
    expect(body.data.session.brief?.goals?.document).toBe(true);
  });

  it('illustrated PDF and DOCX final artifacts (skill + PNG embed, no warning)', async () => {
    const png = await encodePngRgba({
      width: 4,
      height: 4,
      rgba: Uint8Array.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 255 : i * 3)) });
    const pdfOut = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: {
        markdown: '# 螢光蛙\n\n技術分析內文。',
        images: [
          {
            artifact_id: 'img1',
            mime: 'image/png',
            placement: { after_block: 0 },
            alt: 'frog',
            bytes: png },
        ] },
      config: { output_format: 'pdf', embed_images: true } });
    expect(pdfOut.ok).toBe(true);
    if (pdfOut.ok) {
      expect(pdfOut.warnings ?? []).toEqual([]);
      expect(pdfOut.artifact?.meta?.illustrated).toBe(true);
      expect(new TextDecoder().decode(pdfOut.artifact!.bytes!.slice(0, 5))).toBe('%PDF-');
      expect(new TextDecoder().decode(pdfOut.artifact!.bytes!)).toContain('/FlateDecode');
    }

    const docxOut = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: {
        markdown: '# Report\n\nBody',
        images: [
          {
            artifact_id: 'img1',
            mime: 'image/png',
            placement: { after_block: 0 },
            alt: 'x',
            bytes: png },
        ] },
      config: { output_format: 'docx' } });
    expect(docxOut.ok).toBe(true);
    if (docxOut.ok) {
      expect(docxOut.artifact?.mime).toBe(DOCX_MIME);
      expect(docxOut.artifact?.bytes?.[0]).toBe(0x50);
      expect(docxOut.artifact?.meta?.illustrated).toBe(true);
    }
  });

  it('task path: writer→assembler PDF succeeds with checkpoints', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');
    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'PDF Crew',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write md',
          reads: ['user_input'],
          writes: ['step_1_output'] },
        {
          id: 's2',
          step_order: 2,
          worker_ref: assemblerRef,
          prompt: 'Assemble pdf',
          reads: ['step_1_output'],
          writes: ['step_2_output'] },
      ] });
    await persistChatRunContext(db, 'test-user-1', crew.id, emptyRunContext(), null);

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'Cafe promo PDF' },
      'test',
    );
    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: 'Cafe promo PDF' });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect((settled?.checkpoints?.length ?? 0) >= 1).toBe(true);
    expect(settled?.output_artifact_ids.length).toBeGreaterThan(0);

    const session = await db
      .prepare(
        `SELECT run_context_json FROM chat_sessions WHERE crew_ref = ? LIMIT 1`,
      )
      .bind(crew.id)
      .first<{ run_context_json: string | null }>();
    // May be null if no chat session row was created for this crew — insert one for assert path.
    if (!session) {
      await db
        .prepare(
          `INSERT INTO chat_sessions (
             id, owner_user_id, title, status, pinned, crew_ref,
             last_message_at, message_seq, created_at, updated_at, brief_json
           ) VALUES (?, ?, 't', 'active', 0, ?, NULL, 0, ?, ?, NULL)`,
        )
        .bind(
          `cs_${crypto.randomUUID().slice(0, 8)}`,
          'test-user-1',
          crew.id,
          new Date().toISOString(),
          new Date().toISOString(),
        )
        .run();
    }
  });

  it('task failure → recovery envelope with prior artifact preserved', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Fail on designer',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write',
          reads: ['user_input'],
          writes: ['step_1_output'] },
        {
          id: 's2',
          step_order: 2,
          worker_ref: designerRef,
          prompt: 'Illustrate',
          reads: ['step_1_output'],
          writes: ['step_2_output'] },
      ] });

    const chatId = `cs_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO chat_sessions (
           id, owner_user_id, title, status, pinned, crew_ref,
           last_message_at, message_seq, created_at, updated_at, brief_json
         ) VALUES (?, ?, 'fail-case', 'active', 0, ?, NULL, 0, ?, ?, NULL)`,
      )
      .bind(chatId, 'test-user-1', crew.id, now, now)
      .run();

    // No Runware → designer fails after writer checkpoint.
    const failEnv = createTestEnv(db, { RUNWARE_API_KEY: '' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, failEnv);
    });

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'Need illustration' },
      'test',
    );
    const task = await createTaskFromQuote(failEnv, 'test-user-1', quote.id, {
      text: 'Need illustration' });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('failed');
    expect(settled?.failure_envelope).toBeTruthy();
    expect(settled?.failure_envelope?.recovery_choices).toEqual([
      'retry_same',
      'replan_remaining',
      'edit_requirement',
    ]);
    expect(settled?.failure_envelope?.completed_artifact_ids.length).toBeGreaterThanOrEqual(1);
    expect(settled?.checkpoints?.length).toBeGreaterThanOrEqual(1);
    expect(settled?.output_artifact_ids.length).toBeGreaterThanOrEqual(1);

    const ctxRow = await db
      .prepare(`SELECT run_context_json, rolling_summary FROM chat_sessions WHERE id = ?`)
      .bind(chatId)
      .first<{ run_context_json: string; rolling_summary: string | null }>();
    expect(ctxRow?.run_context_json).toBeTruthy();
    const ctx = JSON.parse(ctxRow!.run_context_json) as {
      latest_failure?: { error_code?: string };
      checkpoints?: unknown[];
    };
    expect(ctx.latest_failure?.error_code).toBeTruthy();
    expect((ctx.checkpoints?.length ?? 0) >= 1).toBe(true);
  });

  it('same-session modification uses RunContext rebuild-from for format_only', () => {
    const ctx = {
      ...emptyRunContext(),
      last_task_id: 'task_1',
      checkpoints: [
        {
          step_order: 1,
          worker_ref: 'writer.mid.gemini-3.5-flash-lite',
          artifact_id: 'a1',
          mime: 'text/markdown' },
        {
          step_order: 2,
          worker_ref: 'graphic_designer.junior.seedream-5.0-lite',
          artifact_id: 'a2',
          mime: 'image/png' },
        {
          step_order: 3,
          worker_ref: 'document_assembler.utility.local',
          artifact_id: 'a3',
          mime: 'application/pdf' },
      ] };
    const scope = classifyChangeScope('改成 docx 格式');
    expect(scope).toBe('format_only');
    expect(earliestRebuildStep(scope, ctx.checkpoints)).toBe(3);

    const imageScope = classifyChangeScope('換插圖');
    expect(imageScope).toBe('image_only');
    expect(earliestRebuildStep(imageScope, ctx.checkpoints)).toBe(2);
  });

  it('deterministic illustrated PDF plan reads writer + designer outputs', async () => {
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test' });
    // 「研究」triggers researcher-before-writer when goal is present.
    const plan = buildDeterministicPdfCrewPlan(
      '圖文 PDF 螢光蛙研究',
      allowlist,
      { includeIllustrations: true },
    );
    expect(plan).toBeTruthy();
    expect(plan!.steps.length).toBeGreaterThanOrEqual(3);
    const assembler = plan!.steps[plan!.steps.length - 1]!;
    const writer = plan!.steps.find((s) => /文員|作家|撰/i.test(s.role_label ?? ''));
    const designer = plan!.steps.find((s) => /設計|影像|插圖/i.test(s.role_label ?? ''));
    expect(writer).toBeTruthy();
    expect(designer).toBeTruthy();
    expect(assembler.reads).toEqual(
      expect.arrayContaining([writer!.writes![0]!, designer!.writes![0]!]),
    );
  });

  it('task path illustrated PDF embeds image when designer mock returns PNG', async () => {
    const png = await encodePngRgba({
      width: 72,
      height: 128,
      rgba: Uint8Array.from({ length: 72 * 128 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 40)) });
    const registry = createMockProviderRegistry();
    setProviderRegistry({
      ...registry,
      async executeText(req) {
        const text = `# Long report\n\n## Section heading\n\n${'FULL_BODY_TOKEN '.repeat(700)}`;
        return {
          text,
          usage: {
            provider: 'mock',
            model_route: req.model_route,
            input_tokens: 100,
            output_tokens: 2500 } };
      } });
    let sentPositivePrompt = '';
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
        const task = body[0] ?? {};
        sentPositivePrompt = String(task.positivePrompt ?? '');
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                imageURL: 'https://cdn.example/illust.png',
                cost: 0.02 },
            ] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('cdn.example/illust.png')) {
        return new Response(png, { status: 200 });
      }
      return new Response('nf', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchImpl);

    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Illustrated PDF',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write report',
          reads: ['user_input'],
          writes: ['step_1_output'] },
        {
          id: 's2',
          step_order: 2,
          worker_ref: designerRef,
          prompt: 'Illustrate',
          reads: ['step_1_output'],
          writes: ['step_2_output'] },
        {
          id: 's3',
          step_order: 3,
          worker_ref: assemblerRef,
          prompt: 'Assemble illustrated pdf',
          reads: ['step_1_output', 'step_2_output'],
          writes: ['step_3_output'] },
      ] });

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'Illustrated PDF about frogs' },
      'test',
    );
    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: 'Illustrated PDF about frogs' });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled?.checkpoints?.length).toBe(3);

    // output_artifact_ids is newest-first (final PDF).
    const lastArt = settled!.output_artifact_ids[0]!;
    const ver = await db
      .prepare(
        `SELECT object_key, mime_type FROM artifact_versions WHERE artifact_id = ? ORDER BY version DESC LIMIT 1`,
      )
      .bind(lastArt)
      .first<{ object_key: string; mime_type: string }>();
    expect(ver?.mime_type).toContain('pdf');
    const obj = await env.ASSETS.get(ver!.object_key);
    expect(obj).toBeTruthy();
    const bytes = new Uint8Array(await obj!.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith('%PDF')).toBe(true);
    expect(text.includes('/FlateDecode') || text.includes('/DCTDecode')).toBe(true);
    if (sentPositivePrompt) {
      expect(sentPositivePrompt).toContain('Section heading');
      expect(sentPositivePrompt.length).toBeLessThanOrEqual(1500);
      expect(sentPositivePrompt).not.toContain('FULL_BODY_TOKEN');
    }
  });
});
