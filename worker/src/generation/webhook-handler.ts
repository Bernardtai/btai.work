/**
 * Idempotent webhook / poll race seam — shared handler even without public endpoint yet.
 */

import { buildProgressFingerprint, evaluateLiveness } from './liveness';
import type { ProviderJobRepository } from './repository';
import type { DurableStatusResult } from './durable-provider';
import type { GenerationModality, GenerationState } from './types';

export interface ProviderUpdateEvent {
  provider: string;
  delivery_id: string;
  provider_job_id: string;
  task_id?: string;
  status: DurableStatusResult;
  source: 'webhook' | 'poll' | 'reconciler';
  now_ms: number;
  cancelled?: boolean;
  cancel_may_still_charge?: boolean;
}

export interface ApplyProviderUpdateResult {
  applied: boolean;
  ignored: boolean;
  reason: string;
  next_state?: GenerationState;
  billing?: 'hold' | 'release' | 'capture';
  sleep_ms?: number;
}

export async function applyProviderUpdate(
  repo: ProviderJobRepository,
  jobId: string,
  event: ProviderUpdateEvent,
  opts: {
    lease_token?: string;
    modality: GenerationModality;
  },
): Promise<ApplyProviderUpdateResult> {
  if (event.source === 'webhook') {
    const receipt = await repo.insertWebhookReceipt({
      id: `${event.provider}:${event.delivery_id}`,
      provider: event.provider,
      delivery_id: event.delivery_id,
      provider_job_id: event.provider_job_id,
      task_id: event.task_id ?? null,
      received_at: new Date(event.now_ms).toISOString(),
    });
    // Duplicate delivery — still allow reconcile if state not terminal, but skip side effects stamp
    void receipt;
  }

  const job = await repo.getById(jobId);
  if (!job) return { applied: false, ignored: false, reason: 'not_found' };

  const fingerprint = buildProgressFingerprint({
    status: event.status.status,
    progress: event.status.progress,
    artifact_present: Boolean(event.status.artifactUrl),
    extra: event.status.metadataHint,
  });

  const decision = evaluateLiveness({
    modality: opts.modality,
    current_state: job.state,
    provider_status: event.status.status,
    progress_fingerprint: fingerprint,
    previous_fingerprint: job.last_progress_fingerprint,
    last_progress_at_ms: job.last_progress_at
      ? Date.parse(job.last_progress_at)
      : null,
    submitted_at_ms: job.submitted_at ? Date.parse(job.submitted_at) : null,
    now_ms: event.now_ms,
    poll_count: job.poll_count + (event.source === 'poll' ? 1 : 0),
    cancelled: event.cancelled,
    cancel_may_still_charge: event.cancel_may_still_charge,
    job_id_for_jitter_seed: job.id,
  });

  const nextCheck =
    decision.sleep_ms > 0
      ? new Date(event.now_ms + decision.sleep_ms).toISOString()
      : null;

  const result = await repo.transitionState(jobId, decision.next_state, {
    lease_token: opts.lease_token,
    last_provider_state: event.status.rawStatus ?? event.status.status,
    progress_fingerprint: fingerprint,
    bump_progress: decision.bump_progress,
    next_check_at: nextCheck,
    increment_poll: event.source === 'poll',
    last_error_class:
      decision.action === 'provider_failed' ? decision.error_class : undefined,
    reconciliation_status:
      'reconciliation' in decision ? decision.reconciliation : undefined,
    completed_at:
      decision.next_state === 'succeeded' ||
      decision.next_state === 'failed' ||
      decision.next_state === 'cancelled'
        ? new Date(event.now_ms).toISOString()
        : undefined,
    now: new Date(event.now_ms).toISOString(),
  });

  if (!result.ok) {
    return {
      applied: false,
      ignored: Boolean(result.ignored),
      reason: result.reason,
    };
  }

  return {
    applied: true,
    ignored: false,
    reason: decision.action,
    next_state: decision.next_state,
    billing: decision.billing,
    sleep_ms: decision.sleep_ms,
  };
}
