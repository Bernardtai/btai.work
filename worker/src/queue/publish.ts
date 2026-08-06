import type { Env } from '../env';
import { getInlineTaskQueue, type InlineTaskQueue } from './inline';
import { createTaskQueueMessage, type TaskQueueMessage } from './message';

export type TaskQueuePublisher = Pick<Queue<TaskQueueMessage>, 'send'> | InlineTaskQueue;

export type PublishTaskOptions = {
  /**
   * Request ExecutionContext — required for inline mode so fire-and-forget
   * execute continues after createTask returns. Production CF Queue does not
   * need this (consumer runs in a separate invocation).
   */
  executionCtx?: { waitUntil(promise: Promise<unknown>): void };
};

/**
 * Inline mode must process in-process. Tests used to call setHandler manually;
 * live wrangler (`TASK_QUEUE_MODE=inline`) never did — messages were recorded
 * but never consumed, leaving tasks stuck in `queued` with no artifacts.
 *
 * Inline `send` is fire-and-forget (Queue-aligned): createTask returns taskId
 * immediately. Pass `executionCtx.waitUntil` so workerd does not cancel the
 * background promise when the HTTP response completes.
 *
 * Dynamic import avoids a static cycle: publish → consumer → tasks/service → publish.
 */
export function resolveTaskQueuePublisher(
  env: Env,
  options: PublishTaskOptions = {},
): TaskQueuePublisher {
  if (env.TASK_QUEUE_MODE === 'inline') {
    const queue = getInlineTaskQueue();
    queue.setHandler(async (message) => {
      const { processTaskQueueMessage } = await import('./consumer');
      await processTaskQueueMessage(message, env);
    });
    queue.setWaitUntil(
      options.executionCtx
        ? (promise) => options.executionCtx!.waitUntil(promise)
        : null,
    );
    return queue;
  }
  if (!env.TASK_QUEUE) {
    throw new Error('TASK_QUEUE binding is required when TASK_QUEUE_MODE is cloudflare');
  }
  return env.TASK_QUEUE;
}

export async function publishTaskMessage(
  publisher: TaskQueuePublisher,
  input: Pick<TaskQueueMessage, 'task_id' | 'crew_id' | 'user_id' | 'input'>,
): Promise<TaskQueueMessage> {
  const message = createTaskQueueMessage(input);
  await publisher.send(message);
  return message;
}
