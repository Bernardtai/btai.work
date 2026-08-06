/**
 * Integration tests for replan_remaining (success + invalid/rejected paths).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import {
  createTaskFromQuote,
  getTask,
  replanRemainingFromFailedTask,
  ReplanError,
} from './tasks/service';
import { validateReplanHandoff } from './tasks/replan-remaining';
import { createTestDatabase, createTestEnv, seedAuthSession } from './test/sqlite-db';
import { encodePngRgba } from './skills/handlers/png-fit';

describe('replan_remaining service path', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;

  beforeEach(async () => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    await seedAuthSession(db, env);
    vi.unstubAllGlobals();
  });

  it('rejects without explicit approval', async () => {
    await expect(
      replanRemainingFromFailedTask(env, 'test-user-1', 'missing', { approval: false }),
    ).rejects.toMatchObject({ code: 'REPLAN_APPROVAL_REQUIRED' });
  });

  it('validateReplanHandoff rejects missing seed writes', () => {
    expect(() =>
      validateReplanHandoff({
        remainderPlans: [{ step_order: 2, reads: ['step_1_output'] }],
        seedWriteIds: new Set(),
      }),
    ).toThrow(ReplanError);
  });

  it('failed multi-step → approval → replan remaining succeeds with checkpoint seed', async () => {
    const png = await encodePngRgba({
      width: 72,
      height: 128,
      rgba: Uint8Array.from({ length: 72 * 128 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 20)),
    });
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
        const task = body[0] ?? {};
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                imageURL: 'https://cdn.example/replan.png',
                cost: 0.02,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('cdn.example/replan.png')) {
        return new Response(png, { status: 200 });
      }
      return new Response('nf', { status: 404 });
    });

    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Replan PDF',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: designerRef,
          prompt: 'Illustrate',
          reads: ['step_1_output'],
          writes: ['step_2_output'],
        },
        {
          id: 's3',
          step_order: 3,
          worker_ref: assemblerRef,
          prompt: 'Assemble',
          reads: ['step_1_output', 'step_2_output'],
          writes: ['step_3_output'],
        },
      ],
    });

    // First run: no Runware → fail on designer after writer checkpoint.
    const failEnv = createTestEnv(db, { RUNWARE_API_KEY: '' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, failEnv);
    });
    const quote1 = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'Illustrated PDF frogs' },
      'test',
    );
    const failedTask = await createTaskFromQuote(failEnv, 'test-user-1', quote1.id, {
      text: 'Illustrated PDF frogs',
    });
    await getInlineTaskQueue().drain();
    const failed = await getTask(db, 'test-user-1', failedTask.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.failure_envelope?.failed_step_order).toBe(2);
    expect((failed?.checkpoints?.length ?? 0) >= 1).toBe(true);
    const priorArtifactIds = [...(failed?.output_artifact_ids ?? [])];

    // Replan with mocked Runware for remainder (designer + assembler).
    vi.stubGlobal('fetch', fetchImpl);
    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key' });
    // Reuse same ASSETS map from failEnv so writer R2 bytes still exist.
    (env as { ASSETS: typeof failEnv.ASSETS }).ASSETS = failEnv.ASSETS;
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });

    const resumed = await replanRemainingFromFailedTask(env, 'test-user-1', failedTask.id, {
      approval: true,
      text: 'Illustrated PDF frogs',
    });
    expect(resumed.quote_id).toBeTruthy();
    expect(resumed.preserved_artifact_ids.length).toBeGreaterThanOrEqual(1);
    expect(priorArtifactIds.some((id) => resumed.preserved_artifact_ids.includes(id))).toBe(
      true,
    );

    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', resumed.task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled?.output_artifact_ids[0]).toBeTruthy();

    const ver = await db
      .prepare(
        `SELECT mime_type, object_key FROM artifact_versions WHERE artifact_id = ? LIMIT 1`,
      )
      .bind(settled!.output_artifact_ids[0]!)
      .first<{ mime_type: string; object_key: string }>();
    expect(ver?.mime_type).toContain('pdf');
    const obj = await env.ASSETS.get(ver!.object_key);
    const bytes = new Uint8Array(await obj!.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith('%PDF')).toBe(true);
    expect(text.includes('/FlateDecode') || text.includes('/DCTDecode')).toBe(true);

    // Events expose resume progress.
    const events = await db
      .prepare(
        `SELECT event_type FROM task_events WHERE task_id = ? ORDER BY created_at ASC`,
      )
      .bind(resumed.task.id)
      .all<{ event_type: string }>();
    const types = (events.results ?? []).map((e) => e.event_type);
    expect(types).toContain('task.replan_resumed');
  });

  it('rejects replan when handoff seed is incomplete', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');
    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Broken handoff',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: designerRef,
          prompt: 'Illustrate',
          reads: ['step_1_output'],
          writes: ['step_2_output'],
        },
      ],
    });

    const failEnv = createTestEnv(db, { RUNWARE_API_KEY: '' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, failEnv);
    });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'x' },
      'test',
    );
    const task = await createTaskFromQuote(failEnv, 'test-user-1', quote.id, { text: 'x' });
    await getInlineTaskQueue().drain();
    const failed = await getTask(db, 'test-user-1', task.id);
    expect(failed?.status).toBe('failed');

    // Destroy checkpoint artifact object key so handoff validation fails.
    await db
      .prepare(`DELETE FROM artifact_versions WHERE artifact_id IN (
        SELECT artifact_id FROM task_step_checkpoints WHERE task_id = ?
      )`)
      .bind(task.id)
      .run();

    await expect(
      replanRemainingFromFailedTask(failEnv, 'test-user-1', task.id, { approval: true }),
    ).rejects.toMatchObject({ code: 'REPLAN_HANDOFF_INVALID' });
  });
});
