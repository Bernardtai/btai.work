import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { opaqueWorkerRef } from '../catalog/projection';
import { createMyCrew } from '../crews/service';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { createQuote, getQuoteExecutionRow } from '../quotes/service';
import { createTaskFromQuote, getTask } from './service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

describe('My Crew quote → task (chat Start path)', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;

  beforeEach(async () => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db);
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    const auth = await seedAuthSession(db, env);
    authCookie = auth.cookie;
  });

  it('Day-1 PDF My Crew: createQuote persists catalog_steps snapshot and createTask is not 409', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Promo PDF Crew',
      description: 'Writer → document assembler',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          role_label: '作家',
          prompt: 'Draft a short promo one-pager in Markdown.',
          reads: ['user_input'],
          writes: ['draft_md'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: assemblerRef,
          role_label: '文件組裝',
          prompt: 'Assemble the Markdown into a PDF.',
          reads: ['draft_md'],
          writes: ['final_pdf'],
        },
      ],
    });

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'Make a one-page cafe promo PDF for Taipei.' },
      'test',
    );

    const row = await getQuoteExecutionRow(db, 'test-user-1', quote.id);
    expect(row).not.toBeNull();
    const snap = row!.execution_snapshot as {
      execution_kind?: string;
      crew_steps: Array<{ worker_id: string; legacy_worker_id: string | null }>;
      step_plans?: unknown[];
      snow_billable_steps?: unknown[];
    };
    expect(snap.execution_kind).toBe('catalog_steps');
    expect(snap.crew_steps.map((s) => s.worker_id)).toEqual([
      'writer.mid.gemini-3.5-flash-lite',
      'document_assembler.utility.local',
    ]);
    expect(snap.crew_steps[0]?.legacy_worker_id).toBe('writer.standard');
    expect(Array.isArray(snap.step_plans)).toBe(true);
    expect(snap.snow_billable_steps).toEqual([]);

    const createResponse = await app.request(
      '/v1/tasks',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: authCookie,
          'Idempotency-Key': 'my-crew-pdf-task-1',
        },
        body: JSON.stringify({
          quote_id: quote.id,
          input: { text: 'Make a one-page cafe promo PDF for Taipei.' },
        }),
      },
      env,
    );

    expect(createResponse.status).not.toBe(409);
    expect(createResponse.status).toBe(201);
    const body = (await createResponse.json()) as {
      data: { id: string; status: string; steps: Array<{ worker_id: string }> };
    };
    expect(body.data.id).toBeTruthy();
    expect(['succeeded', 'queued', 'running']).toContain(body.data.status);
    expect(body.data.steps.length).toBe(2);
    expect(body.data.steps.map((s) => s.worker_id)).toEqual([
      'writer.mid.gemini-3.5-flash-lite',
      'document_assembler.utility.local',
    ]);
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', body.data.id);
    expect(settled?.status).toBe('succeeded');
  });

  it('service path: researcher (no legacy_ids) materializes worker_version and does not throw SNAPSHOT_*', async () => {
    const juniorRef = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Research only',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: juniorRef,
          prompt: 'Research the topic',
          reads: ['user_input'],
          writes: ['notes'],
        },
      ],
    });

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'Taipei cafes' },
      'test',
    );

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: 'Taipei cafes',
    });
    expect(task.steps.length).toBe(1);
    expect(task.steps[0]?.worker_id).toBe('researcher.junior.deepseek-v4-flash');
    expect(['queued', 'running']).toContain(task.status);
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
  });
});
