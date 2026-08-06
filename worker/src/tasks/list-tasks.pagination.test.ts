/**
 * P1-10: GET /v1/tasks cursor pagination + ownership isolation.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { createMyCrew } from '../crews/service';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote } from './service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';
import { opaqueWorkerRef } from '../catalog/projection';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { createSession } from '../auth/session';

describe('GET /v1/tasks pagination + ownership', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let cookieA: string;
  let cookieB: string;

  beforeEach(async () => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    const a = await seedAuthSession(db, env, 'test-user-1');
    cookieA = a.cookie;

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
         VALUES (?, ?, ?, 'user', 'active', ?, ?)`,
      )
      .bind('user-b', 'b@test.local', 'User B', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
         VALUES (?, 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      )
      .bind('user-b', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
         VALUES (?, 500000, 0, 1, ?)`,
      )
      .bind('user-b', now)
      .run();
    const { token } = await createSession(db, 'user-b', env);
    cookieB = `btai_session=${token}`;
  });

  it('lists only own tasks, supports cursor, caps artifact ids', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const crewA = await createMyCrew(db, 'test-user-1', {
      title: 'A crew',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
      ],
    });
    const crewB = await createMyCrew(db, 'user-b', {
      title: 'B crew',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
      ],
    });

    for (let i = 0; i < 3; i += 1) {
      const q = await createQuote(db, 'test-user-1', 'crew', crewA.id, { text: `a-${i}` }, 'test');
      await createTaskFromQuote(env, 'test-user-1', q.id, { text: `a-${i}` });
      await getInlineTaskQueue().drain();
      // Ensure distinct created_at for cursor pagination.
      await new Promise((r) => setTimeout(r, 5));
    }
    const qB = await createQuote(db, 'user-b', 'crew', crewB.id, { text: 'b-0' }, 'test');
    await createTaskFromQuote(env, 'user-b', qB.id, { text: 'b-0' });
    await getInlineTaskQueue().drain();

    const page1 = await app.request('http://localhost/v1/tasks?limit=2', {
      headers: { Cookie: cookieA },
    }, env);
    expect(page1.status).toBe(200);
    const body1 = (await page1.json()) as {
      data: {
        tasks: Array<{ id: string; output_artifact_ids: string[]; artifact_count: number }>;
        next_cursor: string | null;
      };
    };
    expect(body1.data.tasks).toHaveLength(2);
    expect(body1.data.next_cursor).toBeTruthy();
    for (const t of body1.data.tasks) {
      expect(t.output_artifact_ids.length).toBeLessThanOrEqual(3);
      expect(t).not.toHaveProperty('artifact_ids');
    }

    const page2 = await app.request(
      `http://localhost/v1/tasks?limit=2&cursor=${encodeURIComponent(body1.data.next_cursor!)}`,
      { headers: { Cookie: cookieA } },
      env,
    );
    const body2 = (await page2.json()) as {
      data: { tasks: Array<{ id: string }>; next_cursor: string | null };
    };
    expect(body2.data.tasks.length).toBeGreaterThanOrEqual(1);
    const idsA = new Set([
      ...body1.data.tasks.map((t) => t.id),
      ...body2.data.tasks.map((t) => t.id),
    ]);
    expect(idsA.size).toBeGreaterThanOrEqual(3);

    const other = await app.request('http://localhost/v1/tasks?limit=50', {
      headers: { Cookie: cookieB },
    }, env);
    const bodyB = (await other.json()) as {
      data: { tasks: Array<{ id: string }> };
    };
    expect(bodyB.data.tasks).toHaveLength(1);
    expect(idsA.has(bodyB.data.tasks[0]!.id)).toBe(false);
  });
});
