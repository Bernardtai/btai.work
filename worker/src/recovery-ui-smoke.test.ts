/**
 * Harness smoke: UI recovery payload shape → replan_remaining swap
 * (no paid generation — fail designer via missing Runware key).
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
} from './tasks/service';
import { createTestDatabase, createTestEnv, seedAuthSession } from './test/sqlite-db';

/** Mirrors apps/web recoveryOffer.buildReplanRemainingRequestBody */
function uiReplanBody(replacement_worker_ref: string) {
  return {
    approval: true as const,
    replacement_worker_ref,
  };
}

describe('smoke: UI payload → replan swap route', () => {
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

  it('posts opaque replacement_worker_ref → new quote + swapped step + checkpoint kept', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');
    const altRef = await opaqueWorkerRef('image_extender.utility.runware');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'UI smoke illustrated PDF',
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
          reads: ['user_input'],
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

    const failEnv = createTestEnv(db, { RUNWARE_API_KEY: '' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, failEnv);
    });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'smoke frogs' },
      'test',
    );
    const failedTask = await createTaskFromQuote(failEnv, 'test-user-1', quote.id, {
      text: 'smoke frogs',
    });
    await getInlineTaskQueue().drain();
    const failed = await getTask(failEnv.DB, 'test-user-1', failedTask.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.failure_envelope?.candidate_options?.length ?? 0).toBeGreaterThanOrEqual(1);
    // Consumer envelope: no model/provider leakage
    expect(JSON.stringify(failed?.failure_envelope)).not.toMatch(
      /seedream|runware|deepseek|openrouter|graphic_designer\./i,
    );

    const failStep = await failEnv.DB.prepare(
      `SELECT id, failure_json FROM task_steps WHERE task_id = ? AND status = 'failed' LIMIT 1`,
    )
      .bind(failedTask.id)
      .first<{ id: string; failure_json: string }>();
    const envelope = JSON.parse(failStep!.failure_json) as {
      failed_worker_ref: string;
      candidate_worker_refs: string[];
      completed_artifact_ids: string[];
      candidate_options?: Array<{ worker_ref: string; role_label: string }>;
    };
    envelope.candidate_worker_refs = [envelope.failed_worker_ref, altRef];
    await failEnv.DB.prepare(`UPDATE task_steps SET failure_json = ? WHERE id = ?`)
      .bind(JSON.stringify(envelope), failStep!.id)
      .run();

    // UI choice → POST body
    const body = uiReplanBody(altRef);
    expect(body.replacement_worker_ref).toMatch(/^wkr_/);
    expect(body.approval).toBe(true);

    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key' });
    (env as { ASSETS: typeof failEnv.ASSETS }).ASSETS = failEnv.ASSETS;
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });

    const resumed = await replanRemainingFromFailedTask(env, 'test-user-1', failedTask.id, {
      ...body,
      text: 'smoke frogs',
    });
    expect(resumed.swapped_worker_ref).toBe(altRef);
    expect(resumed.quote_id).not.toBe(quote.id);
    expect(resumed.preserved_artifact_ids.length).toBeGreaterThanOrEqual(1);
    expect(
      envelope.completed_artifact_ids.every((id) =>
        resumed.preserved_artifact_ids.includes(id),
      ),
    ).toBe(true);

    const snap = await env.DB.prepare(
      `SELECT route_snapshot_json FROM quotes WHERE id = ?`,
    )
      .bind(resumed.quote_id)
      .first<{ route_snapshot_json: string }>();
    const parsed = JSON.parse(snap!.route_snapshot_json) as {
      step_plans: Array<{ step_order: number; worker_ref?: string }>;
    };
    expect(parsed.step_plans.find((p) => p.step_order === 2)?.worker_ref).toBe(altRef);
  });
});
