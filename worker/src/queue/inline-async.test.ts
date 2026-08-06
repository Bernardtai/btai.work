import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getInlineTaskQueue,
  resetInlineTaskQueue,
} from './inline';
import {
  processTaskQueueMessage,
  resetTaskQueueConsumerState,
  wasTaskQueueMessageHandled,
} from './consumer';
import { publishTaskMessage, resolveTaskQueuePublisher } from './publish';
import type { Env } from '../env';

vi.mock('../tasks/service', () => ({
  executeTask: vi.fn().mockImplementation(async () => {
    await new Promise((r) => setTimeout(r, 80));
  }),
}));

function createTestEnv(overrides: Partial<Env> = {}): Env {
  return {
    ENVIRONMENT: 'test',
    PUBLIC_APP_URL: 'http://localhost:5173',
    PUBLIC_API_URL: 'http://localhost:8787',
    TASK_QUEUE_MODE: 'inline',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:8787/v1/auth/google/callback',
    DB: {} as D1Database,
    KV: {} as KVNamespace,
    ASSETS: {} as R2Bucket,
    ...overrides,
  };
}

describe('inline queue · fire-and-forget (Queue-aligned)', () => {
  beforeEach(() => {
    resetInlineTaskQueue();
    resetTaskQueueConsumerState();
  });

  it('send returns before slow handler finishes', async () => {
    const env = createTestEnv();
    const queue = getInlineTaskQueue();
    let finished = false;
    queue.setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
      finished = true;
    });

    const started = Date.now();
    const message = await publishTaskMessage(queue, {
      task_id: 'task-ff',
      crew_id: 'official.snow-scene-short',
      user_id: 'user-ff',
    });
    const elapsed = Date.now() - started;

    expect(elapsed).toBeLessThan(50);
    expect(finished).toBe(false);
    expect(queue.consumed).toHaveLength(1);
    expect(queue.consumed[0]).toEqual(message);

    await queue.drain();
    expect(finished).toBe(true);
    expect(wasTaskQueueMessageHandled('task-ff')).toBe(true);
  });

  it('auto-wired publisher does not block on executeTask', async () => {
    const env = createTestEnv();
    const started = Date.now();
    await publishTaskMessage(resolveTaskQueuePublisher(env), {
      task_id: 'task-autowire-ff',
      crew_id: 'official.snow-scene-short',
      user_id: 'user-autowire-ff',
    });
    expect(Date.now() - started).toBeLessThan(50);
    expect(wasTaskQueueMessageHandled('task-autowire-ff')).toBe(false);

    await getInlineTaskQueue().drain();
    expect(wasTaskQueueMessageHandled('task-autowire-ff')).toBe(true);
  });

  it('inline publisher registers waitUntil so background work outlives the response', async () => {
    const env = createTestEnv();
    const waited: Promise<unknown>[] = [];
    const publisher = resolveTaskQueuePublisher(env, {
      executionCtx: {
        waitUntil(promise) {
          waited.push(promise);
        },
      },
    });

    await publishTaskMessage(publisher, {
      task_id: 'task-waituntil',
      crew_id: 'official.snow-scene-short',
      user_id: 'user-waituntil',
    });

    expect(waited).toHaveLength(1);
    await getInlineTaskQueue().drain();
    expect(wasTaskQueueMessageHandled('task-waituntil')).toBe(true);
  });
});
