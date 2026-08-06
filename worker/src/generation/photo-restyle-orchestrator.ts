/**
 * Photo Restyle durable orchestration core — injectable step/sleep for tests.
 * No executeTask / submitAndPoll. Billing finalize is single-owner via finalize callback.
 */

import type { GenerationPolicy } from './policy';
import {
  DEFAULT_GENERATION_POLICY,
  leaseTtlMs,
  nextPollDelayMs,
  safetyHorizonMs,
} from './policy';
import { evaluateLiveness, buildProgressFingerprint, leaseExpiryIso } from './liveness';
import type { ProviderJobRepository } from './repository';
import type { DurableStatusResult } from './durable-provider';
import {
  PHOTO_RESTYLE_STAGE_INDEX,
  PHOTO_RESTYLE_STAGE_KEY,
} from './long-media';
import { emitGenerationEvent } from './telemetry';

export interface DurableStepRunner {
  do<T>(
    name: string,
    config: { retries?: { limit: number; delay: number; backoff: 'constant' | 'linear' | 'exponential' }; timeout?: string | number },
    fn: () => Promise<T>,
  ): Promise<T>;
  sleep(name: string, ms: number): Promise<void>;
}

export interface PhotoRestyleOrchestratorDeps {
  repo: ProviderJobRepository;
  taskId: string;
  attemptId: string;
  userId: string;
  workflowInstanceId: string;
  leaseToken: string;
  style: string;
  /** Deterministic max poll iterations (replay-safe bound). */
  maxPollIterations?: number;
  policy?: GenerationPolicy;
  now: () => number;
  submit: () => Promise<{
    providerJobId: string;
    immediateCompleted: boolean;
    artifactUrl?: string;
    cost?: number;
  }>;
  checkStatus: (providerJobId: string) => Promise<DurableStatusResult>;
  /** Persist artifact bytes (e.g. R2) and return a durable ref — never return raw bytes across Workflow steps. */
  storeArtifactBytes: (bytes: Uint8Array) => Promise<{ storage_key: string }>;
  loadArtifactBytes: (storageKey: string) => Promise<Uint8Array>;
  fetchArtifact: (providerJobId: string, url?: string) => Promise<{ bytes: Uint8Array; url: string }>;
  continueLocal: (bytes: Uint8Array, costUsd: number, style: string) => Promise<{
    restyle: { write_id: string; artifact_key: string; bytes: Uint8Array };
    sizes: Array<{ write_id: string; artifact_key: string; bytes: Uint8Array; width: number; height: number }>;
    size_count: number;
    provider_cost_usd: number;
    actual_credits: number;
  }>;
  finalize: (result: {
    restyle: { write_id: string; artifact_key: string; bytes: Uint8Array };
    sizes: Array<{ write_id: string; artifact_key: string; bytes: Uint8Array; width: number; height: number }>;
    size_count: number;
    provider_cost_usd: number;
    actual_credits: number;
  }) => Promise<{ captured: boolean }>;
  releaseOnFail: () => Promise<void>;
  markTaskRunning: () => Promise<void>;
}

const SHORT_ATTEMPT = {
  retries: { limit: 2, delay: 2_000, backoff: 'exponential' as const },
  timeout: '30 seconds' as const,
};

/**
 * Full durable pilot path. Step names are deterministic from local loop index
 * (not D1 poll_count) so Workflow replay cannot collide.
 */
export async function runPhotoRestyleDurableOrchestration(
  step: DurableStepRunner,
  deps: PhotoRestyleOrchestratorDeps,
): Promise<{ status: string; task_id: string; polls: number }> {
  const policy = deps.policy ?? DEFAULT_GENERATION_POLICY;
  const maxPolls = deps.maxPollIterations ?? 200;

  await step.do('validate-and-claim', SHORT_ATTEMPT, async () => {
    await deps.markTaskRunning();
    return { ok: true as const };
  });

  const jobMeta = await step.do('ensure-job-row-restyle', SHORT_ATTEMPT, async () => {
    const now = deps.now();
    const horizon = safetyHorizonMs('image', policy);
    const job = await deps.repo.create({
      id: `pj_${deps.taskId}_${deps.attemptId}_${PHOTO_RESTYLE_STAGE_KEY}`.replace(
        /[^a-zA-Z0-9_-]/g,
        '_',
      ),
      task_id: deps.taskId,
      attempt_id: deps.attemptId,
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: PHOTO_RESTYLE_STAGE_INDEX,
      provider: 'runware',
      modality: 'image',
      idempotency_key: `runware:${deps.taskId}:${deps.attemptId}:${PHOTO_RESTYLE_STAGE_KEY}`,
      workflow_instance_id: deps.workflowInstanceId,
      safety_horizon_at: new Date(now + horizon).toISOString(),
      now: new Date(now).toISOString(),
    });
    await deps.repo.acquireLease(job.id, {
      owner: deps.workflowInstanceId,
      token: deps.leaseToken,
      expires_at: leaseExpiryIso(now, 60_000, policy),
    });
    await deps.repo.transitionState(job.id, 'submitting', {
      lease_token: deps.leaseToken,
      workflow_instance_id: deps.workflowInstanceId,
      now: new Date(now).toISOString(),
    });
    return { job_id: job.id, existing_provider_job_id: job.provider_job_id };
  });

  const submitResult = await step.do('submit-stage-restyle', SHORT_ATTEMPT, async () => {
    const existing = await deps.repo.getById(jobMeta.job_id);
    if (existing?.provider_job_id) {
      // Crash resume: never resubmit
      emitGenerationEvent({
        event: 'generation_submitted',
        task_id: deps.taskId,
        attempt_id: deps.attemptId,
        workflow_instance_id: deps.workflowInstanceId,
        outcome: 'resume_existing_job',
      });
      return {
        provider_job_id: existing.provider_job_id,
        immediate: false as const,
        cost: undefined as number | undefined,
        artifact_url: undefined as string | undefined,
        resumed: true as const,
      };
    }

    let submitted: Awaited<ReturnType<typeof deps.submit>>;
    try {
      submitted = await deps.submit();
    } catch (error) {
      // Before external job accepted with persisted id — safe to surface infra fail
      await deps.repo.transitionState(jobMeta.job_id, 'needs_reconciliation', {
        lease_token: deps.leaseToken,
        last_error_class: 'SUBMIT_FAILED',
        reconciliation_status: 'needed',
      });
      throw error;
    }

    const persisted = await deps.repo.persistProviderJobId(
      jobMeta.job_id,
      submitted.providerJobId,
      {
        lease_token: deps.leaseToken,
        submitted_at: new Date(deps.now()).toISOString(),
        now: new Date(deps.now()).toISOString(),
      },
    );
    if (!persisted.ok) {
      // Provider accepted the job — never lose the known id. Best-effort recover then hand to reconciler.
      const recovered = await deps.repo.recoverProviderJobId(
        jobMeta.job_id,
        submitted.providerJobId,
        {
          last_error_class: `PERSIST_FAILED:${persisted.reason}`,
          submitted_at: new Date(deps.now()).toISOString(),
          now: new Date(deps.now()).toISOString(),
          next_check_at: new Date(deps.now()).toISOString(),
        },
      );
      if (!recovered.ok || !recovered.job.provider_job_id) {
        await deps.repo.transitionState(jobMeta.job_id, 'needs_reconciliation', {
          lease_token: deps.leaseToken,
          last_error_class: 'PERSIST_JOB_ID_LOST',
          reconciliation_status: 'needed',
          next_check_at: new Date(deps.now()).toISOString(),
        });
        throw new Error(`PERSIST_PROVIDER_JOB_ID:${persisted.reason}`);
      }
      emitGenerationEvent({
        event: 'generation_submitted',
        task_id: deps.taskId,
        attempt_id: deps.attemptId,
        workflow_instance_id: deps.workflowInstanceId,
        outcome: 'persist_recovered_needs_reconcile',
      });
      // Stop Workflow; reconciler owns check/finalize with the saved id (no blind resubmit).
      throw new Error(`PERSIST_PROVIDER_JOB_ID_RECOVERED:${persisted.reason}`);
    }

    emitGenerationEvent({
      event: 'generation_submitted',
      task_id: deps.taskId,
      attempt_id: deps.attemptId,
      workflow_instance_id: deps.workflowInstanceId,
      outcome: 'submitted',
    });

    return {
      provider_job_id: submitted.providerJobId,
      immediate: submitted.immediateCompleted,
      cost: submitted.cost,
      artifact_url: submitted.artifactUrl,
      resumed: false as const,
    };
  });

  let artifactUrl = submitResult.artifact_url;
  let costUsd = submitResult.cost ?? 0.02;
  let done = submitResult.immediate === true && Boolean(artifactUrl);
  let polls = 0;

  if (!done) {
    for (let i = 0; i < maxPolls; i += 1) {
      const checkName = `check-stage-restyle-${i}`;
      const sleepName = `wait-stage-restyle-${i}`;

      const tick = await step.do(checkName, SHORT_ATTEMPT, async () => {
        // Soft attempt timeout inside the step — never rely on CF platform timeout catch.
        // Transient failure → unknown/degraded + hold; reconciler can resume.
        let status: DurableStatusResult;
        try {
          status = await new Promise<DurableStatusResult>((resolve, reject) => {
            const timer = setTimeout(
              () => reject(new Error('SOFT_ATTEMPT_TIMEOUT')),
              20_000,
            );
            void deps
              .checkStatus(submitResult.provider_job_id)
              .then((v) => {
                clearTimeout(timer);
                resolve(v);
              })
              .catch((err: unknown) => {
                clearTimeout(timer);
                reject(err);
              });
          });
        } catch {
          status = { status: 'unknown', rawStatus: 'soft_attempt_timeout_or_network' };
        }
        const job = await deps.repo.getById(jobMeta.job_id);
        if (!job) throw new Error('JOB_MISSING');

        const fingerprint = buildProgressFingerprint({
          status: status.status,
          progress: status.progress,
          artifact_present: Boolean(status.artifactUrl),
          extra: status.metadataHint,
        });
        const decision = evaluateLiveness({
          modality: 'image',
          current_state: job.state,
          provider_status: status.status,
          progress_fingerprint: fingerprint,
          previous_fingerprint: job.last_progress_fingerprint,
          last_progress_at_ms: job.last_progress_at ? Date.parse(job.last_progress_at) : null,
          submitted_at_ms: job.submitted_at ? Date.parse(job.submitted_at) : null,
          now_ms: deps.now(),
          poll_count: i,
          job_id_for_jitter_seed: job.id,
          policy,
        });

        const sleepMs =
          decision.sleep_ms > 0
            ? decision.sleep_ms
            : nextPollDelayMs('image', i, policy, i);

        await deps.repo.transitionState(jobMeta.job_id, decision.next_state, {
          lease_token: deps.leaseToken,
          last_provider_state: status.rawStatus ?? status.status,
          progress_fingerprint: fingerprint,
          bump_progress: decision.bump_progress,
          next_check_at: new Date(deps.now() + sleepMs).toISOString(),
          increment_poll: true,
          last_error_class:
            decision.action === 'provider_failed' ? decision.error_class : undefined,
          reconciliation_status:
            'reconciliation' in decision ? decision.reconciliation : undefined,
          now: new Date(deps.now()).toISOString(),
        });

        if (decision.renew_lease) {
          await deps.repo.renewLease(
            jobMeta.job_id,
            deps.leaseToken,
            leaseExpiryIso(deps.now(), sleepMs, policy),
            new Date(deps.now()).toISOString(),
          );
        }

        emitGenerationEvent({
          event:
            decision.action === 'stalled'
              ? 'generation_stalled'
              : decision.action === 'artifact_ready'
                ? 'generation_progressed'
                : 'generation_status_checked',
          task_id: deps.taskId,
          attempt_id: deps.attemptId,
          workflow_instance_id: deps.workflowInstanceId,
          outcome: decision.action,
        });

        return {
          action: decision.action,
          sleep_ms: sleepMs,
          artifact_url: status.artifactUrl ?? null,
          billing: decision.billing,
        };
      });

      polls = i + 1;

      if (tick.action === 'artifact_ready') {
        artifactUrl = tick.artifact_url ?? artifactUrl;
        done = true;
        break;
      }
      if (tick.action === 'provider_failed') {
        await step.do('finalize-provider-fail', SHORT_ATTEMPT, async () => {
          await deps.repo.transitionState(jobMeta.job_id, 'failed', {
            lease_token: deps.leaseToken,
            completed_at: new Date(deps.now()).toISOString(),
            last_error_class: 'PROVIDER_EXPLICIT_FAIL',
          });
          await deps.releaseOnFail();
          emitGenerationEvent({
            event: 'generation_released',
            task_id: deps.taskId,
            outcome: 'provider_fail',
          });
          return { ok: true as const };
        });
        return { status: 'failed', task_id: deps.taskId, polls };
      }
      if (tick.action === 'manual_review') {
        return { status: 'needs_reconciliation', task_id: deps.taskId, polls };
      }
      // stalled / degraded / continue → sleep then next check
      await step.sleep(sleepName, tick.sleep_ms);
      if (tick.action === 'stalled' || tick.action === 'degraded') {
        // Keep looping at reduced cadence; reconciler can also pick up
        continue;
      }
    }
  }

  if (!done) {
    await step.do('mark-needs-reconciliation', SHORT_ATTEMPT, async () => {
      await deps.repo.transitionState(jobMeta.job_id, 'needs_reconciliation', {
        lease_token: deps.leaseToken,
        reconciliation_status: 'manual_review',
        last_error_class: 'POLL_EXHAUSTED',
      });
      return { ok: true as const };
    });
    return { status: 'needs_reconciliation', task_id: deps.taskId, polls };
  }

  const fetched = await step.do('fetch-artifact-restyle', SHORT_ATTEMPT, async () => {
    await deps.repo.transitionState(jobMeta.job_id, 'artifact_ready', {
      lease_token: deps.leaseToken,
      bump_progress: true,
      progress_fingerprint: 'artifact_ready',
      reconciliation_status: 'needed',
      next_check_at: new Date(deps.now()).toISOString(),
    });
    const art = await deps.fetchArtifact(submitResult.provider_job_id, artifactUrl);
    const stored = await deps.storeArtifactBytes(art.bytes);
    return { byte_length: art.bytes.byteLength, storage_key: stored.storage_key };
  });

  // continue + finalize in one step so Uint8Array never crosses Workflow step boundaries
  await step.do('local-continue-and-finalize', SHORT_ATTEMPT, async () => {
    const claimed = await deps.repo.transitionState(jobMeta.job_id, 'validating', {
      lease_token: deps.leaseToken,
    });
    if (!claimed.ok) {
      // Lost CAS to reconciler/other owner — reload/no-op
      emitGenerationEvent({
        event: 'generation_status_checked',
        task_id: deps.taskId,
        outcome: 'finalize_cas_lost',
      });
      return { captured: false, size_count: 0, skipped: true as const };
    }
    const bytes = await deps.loadArtifactBytes(fetched.storage_key);
    const continued = await deps.continueLocal(bytes, costUsd, deps.style);
    const fin = await deps.finalize(continued);
    await deps.repo.transitionState(jobMeta.job_id, 'succeeded', {
      lease_token: deps.leaseToken,
      completed_at: new Date(deps.now()).toISOString(),
      bump_progress: true,
      progress_fingerprint: 'succeeded',
      reconciliation_status: 'resolved',
    });
    emitGenerationEvent({
      event: 'generation_captured',
      task_id: deps.taskId,
      attempt_id: deps.attemptId,
      outcome: fin.captured ? 'captured' : 'already_captured',
    });
    emitGenerationEvent({
      event: 'generation_completed',
      task_id: deps.taskId,
      attempt_id: deps.attemptId,
      workflow_instance_id: deps.workflowInstanceId,
      outcome: 'succeeded',
    });
    return { captured: fin.captured, size_count: continued.size_count, skipped: false as const };
  });

  return { status: 'succeeded', task_id: deps.taskId, polls };
}

/** Map WorkflowStep to DurableStepRunner (short attempt timeouts). */
export function workflowStepAdapter(step: {
  do: (
    name: string,
    config: unknown,
    fn: () => Promise<unknown>,
  ) => Promise<unknown>;
  sleep: (name: string, duration: number | string) => Promise<void>;
}): DurableStepRunner {
  return {
    async do(name, config, fn) {
      return (await step.do(name, config, fn)) as ReturnType<typeof fn> extends Promise<infer R>
        ? R
        : never;
    },
    async sleep(name, ms) {
      await step.sleep(name, ms);
    },
  };
}

void leaseTtlMs;
