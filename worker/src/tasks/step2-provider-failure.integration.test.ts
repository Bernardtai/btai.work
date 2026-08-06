/**
 * P0-2: step-2 provider failure → release reserved, keep checkpoint, ask_user (no silent re-quote).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { opaqueWorkerRef } from '../catalog/projection';
import { createMyCrew } from '../crews/service';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from './service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

describe('P0-2 step2 provider failure recovery', () => {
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

  it('step2 provider fail → reserved=0, checkpoint readable, recovery ask_user, no silent re-quote', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Fail on designer step2',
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

    // No Runware → designer fails after writer checkpoint (step 2 provider failure).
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
    const quotesBefore = await db
      .prepare(`SELECT COUNT(*) AS n FROM quotes WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ n: number }>();

    const task = await createTaskFromQuote(failEnv, 'test-user-1', quote.id, {
      text: 'Need illustration',
    });
    await getInlineTaskQueue().drain();

    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('failed');
    expect(settled?.failure_envelope).toBeTruthy();
    expect((settled?.failure_envelope?.completed_artifact_ids ?? []).length).toBeGreaterThan(0);

    const reserved = await db
      .prepare(`SELECT reserved_credits, status FROM task_reservations WHERE task_id = ?`)
      .bind(task.id)
      .first<{ reserved_credits: number; status: string }>();
    expect(reserved?.status).toBe('released');
    const wallet = await db
      .prepare(`SELECT reserved_credits FROM wallets WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ reserved_credits: number }>();
    expect(Number(wallet?.reserved_credits ?? 0)).toBe(0);

    const failStep = await db
      .prepare(
        `SELECT failure_json, step_order FROM task_steps WHERE task_id = ? AND status = 'failed' LIMIT 1`,
      )
      .bind(task.id)
      .first<{ failure_json: string; step_order: number }>();
    expect(failStep?.step_order).toBe(2);
    const envelope = JSON.parse(failStep!.failure_json) as {
      recovery?: {
        action?: string;
        needs_new_quote?: boolean;
        silent_paid_recovery?: boolean;
      };
      completed_artifact_ids?: string[];
    };
    expect(envelope.completed_artifact_ids?.length).toBeGreaterThan(0);
    expect(envelope.recovery?.silent_paid_recovery).toBe(false);
    expect(envelope.recovery?.action).toBe('ask_user');
    expect(envelope.recovery?.needs_new_quote).toBe(true);

    const failEvent = await db
      .prepare(
        `SELECT payload_json FROM task_events
         WHERE task_id = ? AND event_type = 'task.failed'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(task.id)
      .first<{ payload_json: string }>();
    const payload = JSON.parse(failEvent!.payload_json) as {
      recovery?: { action?: string };
      silent_paid_recovery?: boolean;
      released_reserved?: boolean;
    };
    expect(payload.released_reserved).toBe(true);
    expect(payload.silent_paid_recovery).toBe(false);
    expect(payload.recovery?.action).toBeTruthy();

    const quotesAfter = await db
      .prepare(`SELECT COUNT(*) AS n FROM quotes WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ n: number }>();
    // No silent re-quote on failure exit.
    expect(Number(quotesAfter?.n ?? 0)).toBe(Number(quotesBefore?.n ?? 0));
  });
});
