import { describe, expect, it, beforeEach, vi } from 'vitest';

vi.mock('../tasks/service', () => ({
  executeTask: vi.fn().mockResolvedValue(undefined),
}));

import app from '../app';
import { executeTask } from '../tasks/service';
import {
  getInlineTaskQueue,
  resetInlineTaskQueue,
} from '../queue/inline';
import {
  handleTaskQueueBatch,
  processTaskQueueMessage,
  resetTaskQueueConsumerState,
  wasTaskQueueMessageHandled,
} from '../queue/consumer';
import {
  createTaskQueueMessage,
  isTaskQueueMessage,
  type TaskQueueMessage,
} from '../queue/message';
import { publishTaskMessage, resolveTaskQueuePublisher } from '../queue/publish';
import type { Env } from '../env';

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

describe('task queue message contract', () => {
  it('accepts valid task queue messages', () => {
    const message = createTaskQueueMessage({
      task_id: 'task-1',
      crew_id: 'official.snow-scene-short',
      user_id: 'user-1',
    });

    expect(isTaskQueueMessage(message)).toBe(true);
    expect(message.enqueued_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('rejects invalid task queue messages', () => {
    expect(isTaskQueueMessage({ task_id: 'task-1' })).toBe(false);
    expect(isTaskQueueMessage(null)).toBe(false);
  });
});

describe('publish to inline consume path', () => {
  beforeEach(() => {
    resetInlineTaskQueue();
    resetTaskQueueConsumerState();
  });

  it('publishes and consumes a task message inline', async () => {
    const env = createTestEnv();
    const queue = getInlineTaskQueue();
    queue.setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });

    const message = await publishTaskMessage(resolveTaskQueuePublisher(env), {
      task_id: 'task-abc',
      crew_id: 'official.snow-scene-short',
      user_id: 'user-abc',
    });

    expect(queue.consumed).toHaveLength(1);
    expect(queue.consumed[0]).toEqual(message);
    await queue.drain();
    expect(wasTaskQueueMessageHandled('task-abc')).toBe(true);
  });

  it('auto-wires inline consumer when no manual setHandler (live wrangler path)', async () => {
    const env = createTestEnv();
    // Do not call setHandler — resolveTaskQueuePublisher must install the default.
    const message = await publishTaskMessage(resolveTaskQueuePublisher(env), {
      task_id: 'task-autowire',
      crew_id: 'official.snow-scene-short',
      user_id: 'user-autowire',
    });

    expect(getInlineTaskQueue().consumed).toHaveLength(1);
    expect(getInlineTaskQueue().consumed[0]).toEqual(message);
    await getInlineTaskQueue().drain();
    expect(wasTaskQueueMessageHandled('task-autowire')).toBe(true);
  });
});

describe('Cloudflare task queue terminal failure handling', () => {
  it('acks a message when executeTask already persisted terminal failed state', async () => {
    const first = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 'queued' })
      .mockResolvedValueOnce({ status: 'failed' });
    const env = createTestEnv({
      DB: {
        prepare: vi.fn(() => ({
          bind: vi.fn(() => ({ first })),
        })),
      } as unknown as D1Database,
    });
    vi.mocked(executeTask).mockRejectedValueOnce(new Error('INPUT_REQUIRED'));

    const ack = vi.fn();
    const retry = vi.fn();
    const body = createTaskQueueMessage({
      task_id: 'task-terminal-failed',
      crew_id: 'crew-image-to-video',
      user_id: 'user-1',
    });
    const message = { body, ack, retry };

    await handleTaskQueueBatch(
      { messages: [message] } as unknown as MessageBatch<TaskQueueMessage>,
      env,
    );

    expect(ack).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
  });
});

describe('GET /v1/health', () => {
  it('returns the api envelope', async () => {
    const response = await app.request(
      '/v1/health',
      {},
      createTestEnv(),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { ok: boolean; service: string };
      request_id: string;
    };
    expect(body.data.ok).toBe(true);
    expect(body.data.service).toBe('btai-work-v2-api');
    expect(body.request_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });
});
