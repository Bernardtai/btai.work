/**
 * Structured task failure envelope + HITL recovery choices.
 * No silent paid retries — user must confirm Quote before remainder rerun.
 */

export type FailureClass =
  | 'provider'
  | 'timeout'
  | 'handoff'
  | 'tool'
  | 'config'
  | 'content'
  | 'fulfillment';

export type RecoveryChoiceId = 'retry_same' | 'replan_remaining' | 'edit_requirement';

/** Consumer-safe swap candidate — opaque ref + role label + comparable cost only. */
export type FailureCandidateOption = {
  worker_ref: string;
  role_label: string;
  /** Comparable Credits when known; null = unknown (UI must not claim cheaper). */
  cost_credits: number | null;
  cost_unknown: boolean;
  /** True when this is the failed worker (retry-same path, not a swap). */
  is_failed?: boolean;
};

export type FailureEnvelope = {
  class: FailureClass;
  error_code: string;
  retryable: boolean;
  failed_step_order: number;
  failed_worker_ref: string;
  completed_artifact_ids: string[];
  candidate_worker_refs: string[];
  /** Role-forward candidates for recovery UI (no model/provider ids). */
  candidate_options?: FailureCandidateOption[];
  captured_credits: number;
  recovery_choices: RecoveryChoiceId[];
  message?: string;
  /** Fine-grained provider failure kind (region_policy | timeout | config_content | …). */
  failure_kind?: string;
  /**
   * Typed consumer contract when region bindings are exhausted (P0-D).
   * Prefer this over re-deriving from message text.
   */
  needs_requote?: boolean;
  /** Structured recovery decision (P0-2) — never silent paid recovery. */
  recovery?: {
    action: 'retry_same' | 'ask_user' | 'abort';
    needs_new_quote: boolean;
    offer?: string;
    reason?: string;
    retry_budget_remaining: number;
    silent_paid_recovery: false;
    execution_error_class?: string;
  };
};

export type StepCheckpoint = {
  step_order: number;
  worker_ref: string;
  artifact_id: string;
  mime: string;
  content_hash?: string;
};

export function buildFailureEnvelope(input: {
  class: FailureClass;
  error_code: string;
  retryable?: boolean;
  failed_step_order: number;
  failed_worker_ref: string;
  checkpoints: StepCheckpoint[];
  candidate_worker_refs?: string[];
  candidate_options?: FailureCandidateOption[];
  captured_credits?: number;
  message?: string;
  failure_kind?: string;
  needs_requote?: boolean;
  recovery?: FailureEnvelope['recovery'];
}): FailureEnvelope {
  return {
    class: input.class,
    error_code: input.error_code,
    retryable: input.retryable ?? true,
    failed_step_order: input.failed_step_order,
    failed_worker_ref: input.failed_worker_ref,
    completed_artifact_ids: input.checkpoints
      .filter((c) => c.step_order < input.failed_step_order)
      .map((c) => c.artifact_id),
    candidate_worker_refs: input.candidate_worker_refs ?? [input.failed_worker_ref],
    ...(input.candidate_options?.length
      ? { candidate_options: input.candidate_options }
      : {}),
    captured_credits: input.captured_credits ?? 0,
    recovery_choices: ['retry_same', 'replan_remaining', 'edit_requirement'],
    ...(input.message ? { message: input.message } : {}),
    ...(input.failure_kind ? { failure_kind: input.failure_kind } : {}),
    ...(input.needs_requote ? { needs_requote: true } : {}),
    ...(input.recovery ? { recovery: input.recovery } : {}),
  };
}

/** Preserve dispatch typed failure_kind (esp. NEEDS_REQUOTE) over message re-classification. */
export function resolveTypedFailureKind(opts: {
  errorCode: string;
  errorMessage: string;
  details?: Record<string, unknown> | null;
  classify: (message: string, opts?: { errorCode?: string }) => string;
}): { failure_kind: string; needs_requote: boolean } {
  const fromDetails = opts.details?.failure_kind;
  if (typeof fromDetails === 'string' && fromDetails.trim()) {
    const kind = fromDetails.trim();
    return {
      failure_kind: kind,
      needs_requote: kind === 'NEEDS_REQUOTE' || opts.details?.needs_requote === true,
    };
  }
  if (
    opts.errorCode === 'WORKER_GEO_UNAVAILABLE' ||
    opts.errorCode === 'NEEDS_REQUOTE' ||
    opts.details?.needs_requote === true
  ) {
    return { failure_kind: 'NEEDS_REQUOTE', needs_requote: true };
  }
  const classified = opts.classify(opts.errorMessage, { errorCode: opts.errorCode });
  return {
    failure_kind: classified,
    needs_requote: false,
  };
}

/** Remainder starts at failed step; prior checkpoints become seed artifacts. */
export function remainderStartOrder(envelope: FailureEnvelope): number {
  return envelope.failed_step_order;
}
