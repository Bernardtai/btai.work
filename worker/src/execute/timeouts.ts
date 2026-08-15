import { emitProviderEvent } from '../telemetry/provider-events';

/**
 * Attempt / step budgets — NOT durable generation deadlines.
 *
 * Long media must use GenerationWorkflow + progress liveness (see ADR-0013).
 * These constants only bound short-path / single-attempt races for non-orchestrated work.
 */

/**
 * @deprecated Name kept for imports. Not a generation deadline under durable orchestrator.
 * Short-path whole-task attempt budget only (non-long-media or legacy tests).
 */
export const TASK_WALL_TIMEOUT_MS = 12 * 60 * 1000;

/** Alias: single task attempt budget (non-durable path). */
export const TASK_ATTEMPT_BUDGET_MS = TASK_WALL_TIMEOUT_MS;

/** Per text LLM step (Lane B). */
export const LLM_STEP_TIMEOUT_MS = 90 * 1000;

/**
 * Per-provider-call timeout for Lane B LLM calls.
 * Must be < LLM_STEP_TIMEOUT_MS so a single provider failure triggers
 * cross-provider fallback (dispatch.ts) instead of burning the full step budget.
 */
export const LLM_PROVIDER_TIMEOUT_MS = 35 * 1000;

/**
 * @deprecated Not a media generation deadline. Single thin-step attempt budget only.
 * Durable media uses provider HTTP attempt timeout + Workflow sleep.
 */
export const MEDIA_STEP_TIMEOUT_MS = 10 * 60 * 1000;

/** Alias clarifying MEDIA_STEP is an attempt budget, not generation wall. */
export const MEDIA_ATTEMPT_TIMEOUT_MS = MEDIA_STEP_TIMEOUT_MS;

/** Per local tool / skill step (Lane A). */
export const LOCAL_TOOL_TIMEOUT_MS = 30 * 1000;

/**
 * document.assemble embeds FontFile2 (≈1.7MB CJK subset). Live zh-TW PDFs
 * take well over the generic 30s Lane A budget; the work still writes the
 * PDF after TOOL_TIMEOUT, which used to mark the parent task failed.
 */
export const DOCUMENT_ASSEMBLE_TIMEOUT_MS = 180 * 1000;

export class TimeoutError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TimeoutError';
    this.code = code;
  }
}

/**
 * Race `work` against a timer. Does not cancel the underlying work (Workers
 * lack AbortController wiring on all providers); the loser is ignored after
 * the winner settles for the caller path.
 */
export async function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  code: string,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new TimeoutError(code, message));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function assertWithinWallBudget(
  startedAtMs: number,
  budgetMs: number = TASK_WALL_TIMEOUT_MS,
): void {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed >= budgetMs) {
    emitProviderEvent({
      kind: 'TASK_WALL',
      provider: 'local',
      signal: 'wall_exceeded',
      elapsed_ms: elapsed,
      budget_ms: budgetMs,
    });
    throw new TimeoutError(
      'TASK_TIMEOUT',
      `Task exceeded wall-clock budget of ${Math.round(budgetMs / 1000)}s.`,
    );
  }
}
