/**
 * Structured execution errors + recovery policy (Spec §2.C).
 * LLM never decides paid side effects; recovery that needs a new Quote must ask.
 */

export type ExecutionErrorClass =
  | 'retryable'
  | 'provider'
  | 'capability'
  | 'validation'
  | 'credits';

export type ClassifiedExecutionError = {
  class: ExecutionErrorClass;
  code: string;
  message: string;
  retryable: boolean;
  /** True when any recovery path would create a new Quote / Capture risk. */
  requires_user_consent_for_paid_recovery: boolean;
  preserve_artifacts: boolean;
  release_credits: boolean;
};

export type RecoveryAction =
  | { type: 'retry_same'; needs_new_quote: false }
  | { type: 'ask_user'; needs_new_quote: boolean; offer: string }
  | { type: 'abort'; needs_new_quote: false; reason: string };

export type RecoveryDecision = {
  error: ClassifiedExecutionError;
  action: RecoveryAction;
  /** Remaining retries allowed for retryable class (0 = exhausted). */
  retry_budget_remaining: number;
  /** Never auto-charge. */
  silent_paid_recovery: false;
};

export const DEFAULT_RETRY_BUDGET = 2;

export type ClassifyExecutionErrorInput = {
  error_code?: string | null;
  error_message?: string | null;
  failure_class?: string | null;
  http_status?: number | null;
};

/**
 * Map provider/task failure signals → stable ExecutionErrorClass.
 * Prefer explicit failure_class / error_code over message scraping.
 */
export function classifyExecutionError(
  input: ClassifyExecutionErrorInput,
): ClassifiedExecutionError {
  const code = (input.error_code ?? '').toUpperCase();
  const failureClass = (input.failure_class ?? '').toLowerCase();
  const msg = (input.error_message ?? '').trim();
  const status = input.http_status ?? 0;

  if (
    failureClass === 'credits' ||
    code === 'INSUFFICIENT_CREDITS' ||
    code === 'QUOTE_EXPIRED' ||
    code === 'QUOTE_ALREADY_USED' ||
    /insufficient credits|quote expired|not enough credits/i.test(msg)
  ) {
    return {
      class: 'credits',
      code: code || 'INSUFFICIENT_CREDITS',
      message: msg || 'Not enough Credits or quote is no longer valid.',
      retryable: false,
      requires_user_consent_for_paid_recovery: true,
      preserve_artifacts: true,
      release_credits: true,
    };
  }

  if (
    failureClass === 'validation' ||
    code === 'VALIDATION_ERROR' ||
    code === 'HANDOFF_INVALID' ||
    code === 'PROMPT_TOO_LONG' ||
    code === 'UNKNOWN_MIME' ||
    /handoff|schema|validation|prompt too long/i.test(msg)
  ) {
    return {
      class: 'validation',
      code: code || 'VALIDATION_ERROR',
      message: msg || 'Plan or step validation failed.',
      retryable: false,
      requires_user_consent_for_paid_recovery: false,
      preserve_artifacts: true,
      release_credits: true,
    };
  }

  if (
    failureClass === 'capability' ||
    code === 'WORKER_NOT_READY' ||
    code === 'CAPABILITY_GAP' ||
    code === 'CIRCUIT_OPEN' ||
    /not runtime_ready|circuit.?open|capability gap|no healthy/i.test(msg)
  ) {
    return {
      class: 'capability',
      code: code || 'CAPABILITY_GAP',
      message: msg || 'Required worker capability is unavailable.',
      retryable: false,
      requires_user_consent_for_paid_recovery: true,
      preserve_artifacts: true,
      release_credits: true,
    };
  }

  if (
    failureClass === 'provider' ||
    code === 'PROVIDER_EXECUTE_FAILED' ||
    code === 'PROVIDER_TIMEOUT' ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /provider|upstream|timeout|temporar/i.test(msg)
  ) {
    const transient = status === 503 || status === 504 || /timeout|temporar|unavailable/i.test(msg);
    return {
      class: 'provider',
      code: code || 'PROVIDER_EXECUTE_FAILED',
      message: msg || 'Upstream provider failed.',
      retryable: transient,
      requires_user_consent_for_paid_recovery: true,
      preserve_artifacts: true,
      release_credits: true,
    };
  }

  if (failureClass === 'retryable' || code === 'RETRYABLE' || status === 429) {
    return {
      class: 'retryable',
      code: code || 'RETRYABLE',
      message: msg || 'Transient failure; may retry within budget.',
      retryable: true,
      requires_user_consent_for_paid_recovery: false,
      preserve_artifacts: true,
      release_credits: false,
    };
  }

  // Default: treat unknown as provider (ask before paid recovery).
  return {
    class: 'provider',
    code: code || 'UNKNOWN_FAILURE',
    message: msg || 'Execution failed.',
    retryable: false,
    requires_user_consent_for_paid_recovery: true,
    preserve_artifacts: true,
    release_credits: true,
  };
}

/**
 * Decide recovery. Paid paths always become ask_user.
 * `silent_paid_recovery` is always false (invariant).
 */
export function decideRecovery(
  error: ClassifiedExecutionError,
  opts?: { retry_budget_remaining?: number },
): RecoveryDecision {
  const budget = opts?.retry_budget_remaining ?? DEFAULT_RETRY_BUDGET;

  if (error.class === 'retryable' && error.retryable && budget > 0) {
    return {
      error,
      action: { type: 'retry_same', needs_new_quote: false },
      retry_budget_remaining: budget - 1,
      silent_paid_recovery: false,
    };
  }

  if (error.class === 'credits') {
    return {
      error,
      action: {
        type: 'ask_user',
        needs_new_quote: true,
        offer: 'Credits are insufficient or the quote expired. Top up or create a new quote before retrying.',
      },
      retry_budget_remaining: 0,
      silent_paid_recovery: false,
    };
  }

  if (error.class === 'validation') {
    return {
      error,
      action: {
        type: 'abort',
        needs_new_quote: false,
        reason: error.message,
      },
      retry_budget_remaining: 0,
      silent_paid_recovery: false,
    };
  }

  if (error.requires_user_consent_for_paid_recovery) {
    return {
      error,
      action: {
        type: 'ask_user',
        needs_new_quote: true,
        offer:
          error.class === 'capability'
            ? 'A required worker is unavailable. Choose an alternative plan or wait — we will not silently re-quote.'
            : 'Retry or swap workers requires your confirmation and a new Quote. Prior artifacts are kept; reserved Credits are released.',
      },
      retry_budget_remaining: 0,
      silent_paid_recovery: false,
    };
  }

  return {
    error,
    action: { type: 'abort', needs_new_quote: false, reason: error.message },
    retry_budget_remaining: 0,
    silent_paid_recovery: false,
  };
}
