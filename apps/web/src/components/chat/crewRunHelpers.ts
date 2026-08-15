import type { PlannerResult, Task, TaskStatus } from '../../lib/api';
import type {
  ChatWorkerSequenceMode,
  ChatWorkerStatus,
  ChatWorkerStep,
} from '../showcase/ChatWorkerSequence';

export const TASK_TERMINAL: TaskStatus[] = ['succeeded', 'failed', 'cancelled'];

export const CHAT_TASK_POLL_MS = 1500;

/**
 * Client poll ceiling — after this, show soft-timeout UX but do NOT mark
 * the run as server `failed` (task may still be running on the Worker).
 */
export const CHAT_TASK_POLL_MAX_MS = 13 * 60 * 1000;

/** Retries for transient getTask network failures before soft-offline UX. */
export const CHAT_TASK_POLL_NETWORK_RETRIES = 3;

export type ChatCrewRunStatus = 'idle' | 'running' | 'succeeded' | 'failed';

/** Persisted per crew_plan message so remount / session pull keep result UI. */
export type ChatCrewRunState = {
  taskId: string | null;
  artifactId: string | null;
  status: ChatCrewRunStatus;
  error?: string | null;
  previewText?: string | null;
  previewMime?: string | null;
  workers?: ChatWorkerStep[];
};

const crewRunByMessageId = new Map<string, ChatCrewRunState>();

/** Survives Strict Mode remount so resume poll only fires once per message. */
const crewRunKickoffByMessageId = new Set<string>();

const INTERNAL_PROMPT_RE =
  /\b(CONSTRAINTS|ACCEPTANCE|USER_DATA|Planner refinement:|PRIOR_STEP_SUMMARY|READS:|WRITES:)\b/i;

export function isTerminalTaskStatus(status: TaskStatus): boolean {
  return TASK_TERMINAL.includes(status);
}

export function mapTaskStepStatus(
  status: Task['steps'][number]['status'],
): ChatWorkerStatus {
  switch (status) {
    case 'running':
      return 'running';
    case 'succeeded':
    case 'skipped':
      return 'done';
    case 'failed':
      return 'failed';
    default:
      return 'waiting';
  }
}

function looksInternalPrompt(text: string): boolean {
  return INTERNAL_PROMPT_RE.test(text) || /^STEP\s+\d+/m.test(text) || text.includes('<USER_DATA>');
}

/** Consumer-safe step blurb — never show raw WorkerInstruction. */
export function consumerStepDescription(step: {
  role_label?: string;
  prompt?: string;
  display_summary?: string;
  reads?: string[];
  writes?: string[];
}): string {
  if (step.display_summary?.trim()) return step.display_summary.trim();
  const role = step.role_label?.trim() || 'Worker';
  const prompt = step.prompt?.trim() ?? '';
  if (!prompt || looksInternalPrompt(prompt)) {
    const writes = step.writes?.length ? step.writes.join('、') : null;
    const reads = step.reads?.includes('user_input') ? '編輯上傳內容' : null;
    return [role, reads, writes ? `輸出 ${writes}` : null].filter(Boolean).join(' · ');
  }
  return prompt;
}

/** Build worker rows from planner plan; optionally overlay live TaskStep statuses. */
export function crewPlanWorkersFromResult(
  result: Extract<PlannerResult, { kind: 'crew_plan' }>,
  task?: Pick<Task, 'steps'> | null,
): ChatWorkerStep[] {
  return result.steps.map((step, index) => {
    const role = step.role_label?.trim() || 'Worker';
    const taskStep = task?.steps.find((s) => s.step_order === index + 1) ?? task?.steps[index];
    return {
      id: `${result.crew_id}-step-${index}-${step.worker_ref}`,
      name: role,
      // Same string → leave role empty so UI does not render "A · A".
      role: '',
      description: consumerStepDescription(step),
      status: taskStep ? mapTaskStepStatus(taskStep.status) : ('waiting' as const),
    };
  });
}

/**
 * Map authoritative GET /tasks/:id into persisted crew-run UI state.
 * Used to rehydrate after reload when local cache is stale/missing.
 */
export function crewRunFromAuthoritativeTask(
  task: Pick<Task, 'id' | 'status' | 'steps' | 'output_artifact_ids' | 'error_message'>,
): ChatCrewRunState {
  const artifactId = task.output_artifact_ids?.[0] ?? null;
  if (task.status === 'succeeded') {
    return {
      taskId: task.id,
      artifactId,
      status: 'succeeded',
      error: null,
    };
  }
  if (task.status === 'failed' || task.status === 'cancelled') {
    return {
      taskId: task.id,
      artifactId,
      status: 'failed',
      error: task.error_message ?? 'Task failed',
    };
  }
  return {
    taskId: task.id,
    artifactId: null,
    status: 'running',
    error: null,
  };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function getCachedCrewRun(messageId: string): ChatCrewRunState | undefined {
  return crewRunByMessageId.get(messageId);
}

export function setCachedCrewRun(messageId: string, state: ChatCrewRunState): void {
  crewRunByMessageId.set(messageId, state);
}

export function clearCachedCrewRun(messageId: string): void {
  crewRunByMessageId.delete(messageId);
  crewRunKickoffByMessageId.delete(messageId);
}

/** Mark that Start/resume already kicked for this message (module-scoped). */
export function markCrewRunKickoff(messageId: string): boolean {
  if (crewRunKickoffByMessageId.has(messageId)) return false;
  crewRunKickoffByMessageId.add(messageId);
  return true;
}

export function hasCrewRunKickoff(messageId: string): boolean {
  return crewRunKickoffByMessageId.has(messageId);
}

export function clearCrewRunKickoff(messageId: string): void {
  crewRunKickoffByMessageId.delete(messageId);
}

/** Map persisted run → ChatWorkerSequence mode (never invents fake done). */
export function sequenceModeFromCrewRun(
  run: ChatCrewRunState | null | undefined,
): ChatWorkerSequenceMode {
  if (!run || run.status === 'idle') return 'plan';
  if (run.status === 'running') return 'running';
  // succeeded or failed — keep finished layout (failed rows stay visible)
  return 'done';
}

/**
 * Decide whether a plan-key change should wipe local run UI.
 * Same crew plan must NOT reset a succeeded/failed run (remount / pull).
 */
export function shouldResetCrewRunOnPlanChange(
  prevPlanKey: string | null,
  nextPlanKey: string,
  run: ChatCrewRunState | null | undefined,
): boolean {
  if (prevPlanKey === null) return false;
  if (prevPlanKey === nextPlanKey) return false;
  void run;
  return true;
}

export function crewPlanKey(
  result: Pick<Extract<PlannerResult, { kind: 'crew_plan' }>, 'crew_id' | 'steps'>,
): string {
  return `${result.crew_id}:${result.steps.length}`;
}

export function isTextPreviewMime(mime: string | null | undefined): boolean {
  if (!mime) return false;
  const lower = mime.toLowerCase();
  if (lower.includes('pdf')) return false;
  return (
    lower.startsWith('text/') ||
    lower.includes('markdown') ||
    lower.includes('json')
  );
}

export function isPdfMime(mime: string | null | undefined): boolean {
  return Boolean(mime && mime.toLowerCase().includes('pdf'));
}

/** Mark step 1 as running so Start never flashes “Preparing Crew”. */
export function withOptimisticFirstRunning(
  workers: ChatWorkerStep[],
): ChatWorkerStep[] {
  if (workers.length === 0) return workers;
  return workers.map((worker, index) =>
    index === 0 ? { ...worker, status: 'running' as const } : { ...worker, status: 'waiting' as const },
  );
}

/** running + null taskId — mid-create leave; remount must clear, not freeze. */
export function isOrphanRunningCrewRun(
  run: ChatCrewRunState | null | undefined,
): boolean {
  return Boolean(run && run.status === 'running' && !run.taskId);
}

/** running + taskId — remount must poll even if kickoff was already marked. */
export function shouldResumeTaskPoll(
  run: ChatCrewRunState | null | undefined,
): boolean {
  return Boolean(run && run.status === 'running' && run.taskId);
}

/** Deduped "Name · Role" heading for worker rows. */
export function formatWorkerHeading(name: string, role: string): string {
  const n = name.trim();
  const r = role.trim();
  if (!n) return r || 'Worker';
  if (!r || n === r) return n;
  return `${n} · ${r}`;
}
