import type { Env } from '../env';
import { executeTask } from '../tasks/service';
import { isTaskQueueMessage, type TaskQueueMessage } from './message';
import {
  dispatchGenerationWorkflow,
  GenerationOrchestratorUnavailableError,
  shouldDispatchToGenerationWorkflow,
  assertDurableBindingReady,
} from '../generation/dispatch';
import { attemptIdForTask, isDurableGenerationCrew } from '../generation/long-media';
import { ProviderJobRepository } from '../generation/repository';
import { PHOTO_RESTYLE_STAGE_KEY } from '../generation/long-media';
import { emitGenerationEvent } from '../generation/telemetry';

export interface TaskQueueConsumerResult {
  task_id: string;
  crew_id: string;
  user_id: string;
  status: 'accepted' | 'workflow_dispatched' | 'rejected';
  handled_at: string;
  workflow_instance_id?: string;
  durable?: boolean;
}

/** Module-level Set is optimization only — correctness via Workflow id + provider_jobs. */
const handledMessages = new Set<string>();
const TERMINAL_TASK_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);

async function isTaskTerminal(db: D1Database, taskId: string): Promise<boolean> {
  try {
    const row = await db
      .prepare(`SELECT status FROM tasks WHERE id = ? LIMIT 1`)
      .bind(taskId)
      .first<{ status: string }>();
    return Boolean(row?.status && TERMINAL_TASK_STATUSES.has(row.status));
  } catch {
    // Ancient/unit harnesses may not provide a queryable D1 binding.
    return false;
  }
}

export function resetTaskQueueConsumerState(): void {
  handledMessages.clear();
}

export function wasTaskQueueMessageHandled(taskId: string): boolean {
  return handledMessages.has(taskId);
}

export async function processTaskQueueMessage(
  message: TaskQueueMessage,
  env: Env,
): Promise<TaskQueueConsumerResult> {
  const repo = new ProviderJobRepository(env.DB);
  try {
    const existing = await repo.getByTaskAttemptStage(
      message.task_id,
      attemptIdForTask(message.task_id, 1),
      PHOTO_RESTYLE_STAGE_KEY,
    );
    if (existing && (existing.state === 'succeeded' || existing.state === 'cancelled')) {
      handledMessages.add(message.task_id);
      return {
        task_id: message.task_id,
        crew_id: message.crew_id,
        user_id: message.user_id,
        status: 'accepted',
        handled_at: new Date().toISOString(),
        durable: true,
      };
    }
  } catch {
    /* migration may be absent in ancient harnesses */
  }

  // Queue delivery is at-least-once. Never revive a Task that a prior delivery
  // already persisted as terminal.
  if (await isTaskTerminal(env.DB, message.task_id)) {
    handledMessages.add(message.task_id);
    return {
      task_id: message.task_id,
      crew_id: message.crew_id,
      user_id: message.user_id,
      status: 'accepted',
      handled_at: new Date().toISOString(),
    };
  }

  handledMessages.add(message.task_id);
  console.info('[task-queue] accepted message', {
    task_id: message.task_id,
    crew_id: message.crew_id,
    user_id: message.user_id,
  });

  if (shouldDispatchToGenerationWorkflow(env, message.crew_id)) {
    assertDurableBindingReady(env, message.crew_id);
    const dispatched = await dispatchGenerationWorkflow(env, {
      task_id: message.task_id,
      crew_id: message.crew_id,
      user_id: message.user_id,
      input: message.input,
    });
    return {
      task_id: message.task_id,
      crew_id: message.crew_id,
      user_id: message.user_id,
      status: 'workflow_dispatched',
      handled_at: new Date().toISOString(),
      workflow_instance_id: dispatched.instance_id,
      durable: true,
    };
  }

  // Flag off or non-pilot: legacy path (telemetry marks non-durable for pilot)
  if (isDurableGenerationCrew(message.crew_id)) {
    emitGenerationEvent({
      event: 'generation_submitted',
      task_id: message.task_id,
      outcome: 'legacy_non_durable',
    });
  }

  await executeTask(env, message.task_id, message.crew_id, message.user_id, message.input ?? {});

  return {
    task_id: message.task_id,
    crew_id: message.crew_id,
    user_id: message.user_id,
    status: 'accepted',
    handled_at: new Date().toISOString(),
    durable: false,
  };
}

export async function handleTaskQueueBatch(
  batch: MessageBatch<TaskQueueMessage>,
  env: Env,
): Promise<void> {
  for (const message of batch.messages) {
    try {
      if (!isTaskQueueMessage(message.body)) {
        console.error('[task-queue] invalid message body', message.body);
        message.retry();
        continue;
      }
      await processTaskQueueMessage(message.body, env);
      message.ack();
    } catch (error) {
      console.error('[task-queue] failed to process message', error);
      if (error instanceof GenerationOrchestratorUnavailableError && error.retryable) {
        // Binding missing / create transient — retry, do NOT terminal-fail or orphan hold
        message.retry();
        continue;
      }
      // executeTask persists business/provider/input failures as terminal before
      // throwing. Ack those messages; retrying cannot repair the same frozen input
      // and would incorrectly move the failed Task back to running.
      try {
        if (await isTaskTerminal(env.DB, message.body.task_id)) {
          message.ack();
          continue;
        }
      } catch (statusError) {
        console.error('[task-queue] failed to inspect task status', statusError);
      }
      message.retry();
    }
  }
}
