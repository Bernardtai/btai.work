export interface TaskQueueMessage {
  task_id: string;
  crew_id: string;
  user_id: string;
  input?: {
    asset_ids?: string[];
    text?: string;
    preserve_mode?: boolean;
  };
  enqueued_at?: string;
}

export function isTaskQueueMessage(value: unknown): value is TaskQueueMessage {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.task_id === 'string' &&
    record.task_id.length > 0 &&
    typeof record.crew_id === 'string' &&
    record.crew_id.length > 0 &&
    typeof record.user_id === 'string' &&
    record.user_id.length > 0 &&
    (record.enqueued_at === undefined || typeof record.enqueued_at === 'string')
  );
}

export function createTaskQueueMessage(
  input: Pick<TaskQueueMessage, 'task_id' | 'crew_id' | 'user_id' | 'input'>,
): TaskQueueMessage {
  return {
    task_id: input.task_id,
    crew_id: input.crew_id,
    user_id: input.user_id,
    ...(input.input ? { input: input.input } : {}),
    enqueued_at: new Date().toISOString(),
  };
}
