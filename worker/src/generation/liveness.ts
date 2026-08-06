/**
 * Progress-based liveness decisions — pure, clock-injectable, no I/O.
 */

import {
  type GenerationPolicy,
  DEFAULT_GENERATION_POLICY,
  leaseTtlMs,
  nextPollDelayMs,
  safetyHorizonMs,
  stallThresholdMs,
} from './policy';
import type {
  GenerationModality,
  GenerationState,
  ProviderNormalizedStatus,
} from './types';

export type LivenessDecision =
  | {
      action: 'continue';
      next_state: GenerationState;
      sleep_ms: number;
      renew_lease: boolean;
      bump_progress: boolean;
      billing: 'hold';
    }
  | {
      action: 'artifact_ready';
      next_state: 'artifact_ready';
      sleep_ms: 0;
      renew_lease: boolean;
      bump_progress: true;
      billing: 'hold';
    }
  | {
      action: 'provider_failed';
      next_state: 'failed';
      sleep_ms: 0;
      renew_lease: false;
      bump_progress: false;
      billing: 'release';
      error_class: string;
    }
  | {
      action: 'stalled';
      next_state: 'stalled';
      sleep_ms: number;
      renew_lease: boolean;
      bump_progress: false;
      billing: 'hold';
      reconciliation: 'needed';
    }
  | {
      action: 'degraded';
      next_state: 'degraded';
      sleep_ms: number;
      renew_lease: boolean;
      bump_progress: false;
      billing: 'hold';
    }
  | {
      action: 'manual_review';
      next_state: 'needs_reconciliation';
      sleep_ms: 0;
      renew_lease: false;
      bump_progress: false;
      billing: 'hold';
      reconciliation: 'manual_review';
    }
  | {
      action: 'cancelled';
      next_state: 'cancelled';
      sleep_ms: 0;
      renew_lease: false;
      bump_progress: false;
      /** Release only when policy says provider cancel evidence allows it. */
      billing: 'release' | 'hold';
      reconciliation?: 'needed';
    };

export interface LivenessInput {
  modality: GenerationModality;
  current_state: GenerationState;
  provider_status: ProviderNormalizedStatus;
  progress_fingerprint: string | null;
  previous_fingerprint: string | null;
  last_progress_at_ms: number | null;
  submitted_at_ms: number | null;
  now_ms: number;
  poll_count: number;
  cancelled?: boolean;
  /** When cancel may still bill provider — hold + reconcile. */
  cancel_may_still_charge?: boolean;
  job_id_for_jitter_seed?: string;
  policy?: GenerationPolicy;
}

function fingerprintChanged(input: LivenessInput): boolean {
  return (
    input.progress_fingerprint != null &&
    input.progress_fingerprint !== input.previous_fingerprint
  );
}

export function evaluateLiveness(input: LivenessInput): LivenessDecision {
  const policy = input.policy ?? DEFAULT_GENERATION_POLICY;
  const seed = hashSeed(input.job_id_for_jitter_seed ?? '', input.poll_count);

  if (input.cancelled) {
    if (input.cancel_may_still_charge) {
      return {
        action: 'cancelled',
        next_state: 'cancelled',
        sleep_ms: 0,
        renew_lease: false,
        bump_progress: false,
        billing: 'hold',
        reconciliation: 'needed',
      };
    }
    return {
      action: 'cancelled',
      next_state: 'cancelled',
      sleep_ms: 0,
      renew_lease: false,
      bump_progress: false,
      billing: 'release',
    };
  }

  if (
    input.submitted_at_ms != null &&
    input.now_ms - input.submitted_at_ms >= safetyHorizonMs(input.modality, policy)
  ) {
    return {
      action: 'manual_review',
      next_state: 'needs_reconciliation',
      sleep_ms: 0,
      renew_lease: false,
      bump_progress: false,
      billing: 'hold',
      reconciliation: 'manual_review',
    };
  }

  if (input.provider_status === 'failed') {
    return {
      action: 'provider_failed',
      next_state: 'failed',
      sleep_ms: 0,
      renew_lease: false,
      bump_progress: false,
      billing: 'release',
      error_class: 'PROVIDER_EXPLICIT_FAIL',
    };
  }

  if (input.provider_status === 'completed') {
    return {
      action: 'artifact_ready',
      next_state: 'artifact_ready',
      sleep_ms: 0,
      renew_lease: true,
      bump_progress: true,
      billing: 'hold',
    };
  }

  if (input.provider_status === 'unknown' || input.provider_status === 'not_found') {
    // not_found shortly after submit can be eventual consistency → degraded, not fail
    return {
      action: 'degraded',
      next_state: 'degraded',
      sleep_ms: policy.degraded_poll_delay_ms,
      renew_lease: true,
      bump_progress: false,
      billing: 'hold',
    };
  }

  // queued | processing | progress
  const progressed = fingerprintChanged(input);
  const lastProgress = input.last_progress_at_ms ?? input.submitted_at_ms ?? input.now_ms;
  const idleMs = input.now_ms - lastProgress;
  const stallMs = stallThresholdMs(input.modality, policy);

  if (!progressed && idleMs >= stallMs) {
    return {
      action: 'stalled',
      next_state: 'stalled',
      sleep_ms: policy.stalled_poll_delay_ms,
      renew_lease: true,
      bump_progress: false,
      billing: 'hold',
      reconciliation: 'needed',
    };
  }

  const sleep = nextPollDelayMs(input.modality, input.poll_count, policy, seed);
  return {
    action: 'continue',
    next_state: 'provider_processing',
    sleep_ms: sleep,
    renew_lease: true,
    bump_progress: progressed,
    billing: 'hold',
  };
}

export function leaseExpiryIso(
  nowMs: number,
  sleepMs: number,
  policy: GenerationPolicy = DEFAULT_GENERATION_POLICY,
): string {
  return new Date(nowMs + leaseTtlMs(sleepMs, policy)).toISOString();
}

function hashSeed(jobId: string, pollCount: number): number {
  let h = pollCount | 0;
  for (let i = 0; i < jobId.length; i += 1) {
    h = (Math.imul(31, h) + jobId.charCodeAt(i)) | 0;
  }
  return h >>> 0;
}

/** Progress fingerprint from normalized provider fields (no PII). */
export function buildProgressFingerprint(parts: {
  status: ProviderNormalizedStatus;
  progress?: number | null;
  artifact_present?: boolean;
  extra?: string | null;
}): string {
  const progress =
    typeof parts.progress === 'number' && Number.isFinite(parts.progress)
      ? String(Math.round(parts.progress))
      : '';
  return [
    parts.status,
    progress,
    parts.artifact_present ? '1' : '0',
    parts.extra ?? '',
  ].join('|');
}
