/**
 * Reconciler — Photo Restyle pilot: due-scan + lease fencing + late harvest.
 * Merges listDueJobs + listNeedingReconciliation; never blind-resubmits.
 */

import type { Env } from '../env';
import { releaseCredits } from '../ledger/service';
import { finalizeDurablePhotoRestyle, loadOwnedReadyImageAsset } from '../tasks/service';
import { ProviderJobRepository } from './repository';
import type { ProviderJobRecord } from './types';
import {
  checkPhotoRestyleStatus,
  continuePhotoRestyleLocal,
  fetchPhotoRestyleArtifact,
  PHOTO_RESTYLE_DEFAULT_STYLE,
  isPhotoRestylePilot,
  photoRestyleTaskUUID,
} from './photo-restyle-durable';
import { PHOTO_RESTYLE_STAGE_KEY } from './long-media';
import { emitGenerationEvent, recordGenerationMetric } from './telemetry';
import { mayReleaseReservation } from './types';
import type { DurableStatusResult } from './durable-provider';

const RECONCILER_OWNER = 'generation-reconciler';

export interface ReconcileReport {
  scanned: number;
  recovered: number;
  late_completions: number;
  manual_review: number;
  orphan_reservations: number;
  captured: number;
  released: number;
  skipped_lease: number;
}

export interface ReconcileDeps {
  checkStatus: (providerJobId: string) => Promise<DurableStatusResult>;
  fetchArtifact: (
    providerJobId: string,
    url?: string,
  ) => Promise<{ bytes: Uint8Array; url: string }>;
  continueLocal: (input: {
    bytes: Uint8Array;
    taskId: string;
    costUsd: number;
    style: string;
  }) => Promise<{
    restyle: { write_id: string; artifact_key: string; bytes: Uint8Array };
    sizes: Array<{
      write_id: string;
      artifact_key: string;
      bytes: Uint8Array;
      width: number;
      height: number;
    }>;
    size_count: number;
    provider_cost_usd: number;
    actual_credits: number;
  }>;
  finalize: (
    taskId: string,
    userId: string,
    pack: {
      restyle: { write_id: string; artifact_key: string; bytes: Uint8Array };
      sizes: Array<{
        write_id: string;
        artifact_key: string;
        bytes: Uint8Array;
        width: number;
        height: number;
      }>;
      size_count: number;
      provider_cost_usd: number;
      actual_credits: number;
    },
  ) => Promise<{ captured: boolean }>;
  resolveStyle: (taskId: string) => Promise<string>;
  resolveCaptureCredits: (taskId: string, suggested: number) => Promise<number>;
}

async function defaultResolveStyle(env: Env, taskId: string): Promise<string> {
  const row = await env.DB.prepare(
    `SELECT q.payload_json AS payload_json
     FROM tasks t
     LEFT JOIN quotes q ON q.id = t.quote_id
     WHERE t.id = ?`,
  )
    .bind(taskId)
    .first<{ payload_json: string | null }>();
  if (row?.payload_json) {
    try {
      const payload = JSON.parse(row.payload_json) as {
        input?: { text?: string };
        text?: string;
      };
      const text = payload.input?.text?.trim() || payload.text?.trim();
      if (text) return text.slice(0, 2000);
    } catch {
      /* ignore */
    }
  }
  return PHOTO_RESTYLE_DEFAULT_STYLE;
}

async function defaultResolveCaptureCredits(
  env: Env,
  taskId: string,
  suggested: number,
): Promise<number> {
  const reserved = await env.DB.prepare(
    `SELECT reserved_credits FROM task_reservations WHERE task_id = ? LIMIT 1`,
  )
    .bind(taskId)
    .first<{ reserved_credits: number }>();
  const ceiling = Math.max(0, Number(reserved?.reserved_credits ?? 0));
  if (ceiling > 0) return Math.min(Math.max(0, suggested), ceiling) || ceiling;
  return Math.max(0, suggested);
}

function buildDefaultDeps(env: Env): ReconcileDeps {
  return {
    checkStatus: async (providerJobId) => {
      if (!env.RUNWARE_API_KEY) {
        return { status: 'unknown', rawStatus: 'no_api_key' };
      }
      return checkPhotoRestyleStatus({
        apiKey: env.RUNWARE_API_KEY,
        providerJobId,
      });
    },
    fetchArtifact: async (providerJobId, url) => {
      return fetchPhotoRestyleArtifact({
        apiKey: env.RUNWARE_API_KEY!,
        providerJobId,
        url,
      });
    },
    continueLocal: async (input) => continuePhotoRestyleLocal(input),
    finalize: async (taskId, userId, pack) =>
      finalizeDurablePhotoRestyle(env, taskId, userId, pack),
    resolveStyle: (taskId) => defaultResolveStyle(env, taskId),
    resolveCaptureCredits: (taskId, suggested) =>
      defaultResolveCaptureCredits(env, taskId, suggested),
  };
}

function hasActiveForeignLease(job: ProviderJobRecord, nowIso: string): boolean {
  return Boolean(
    job.lease_owner &&
      job.lease_owner !== RECONCILER_OWNER &&
      job.lease_expires_at &&
      job.lease_expires_at > nowIso,
  );
}

export async function reconcileGenerationJobs(
  env: Env,
  opts: { now_ms?: number; limit?: number } = {},
  depsOverride?: Partial<ReconcileDeps>,
): Promise<ReconcileReport> {
  const repo = new ProviderJobRepository(env.DB);
  const nowMs = opts.now_ms ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const limit = opts.limit ?? 50;
  const deps: ReconcileDeps = { ...buildDefaultDeps(env), ...depsOverride };

  const report: ReconcileReport = {
    scanned: 0,
    recovered: 0,
    late_completions: 0,
    manual_review: 0,
    orphan_reservations: 0,
    captured: 0,
    released: 0,
    skipped_lease: 0,
  };

  const candidates = await repo.listReconcileCandidates(nowIso, limit);
  report.scanned = candidates.length;

  for (const seed of candidates) {
    if (seed.stage_key !== PHOTO_RESTYLE_STAGE_KEY) continue;

    if (hasActiveForeignLease(seed, nowIso)) {
      report.skipped_lease += 1;
      continue;
    }

    const leaseToken = crypto.randomUUID();
    const acquired = await repo.acquireLease(
      seed.id,
      {
        owner: RECONCILER_OWNER,
        token: leaseToken,
        expires_at: new Date(nowMs + 120_000).toISOString(),
      },
      nowIso,
    );
    if (!acquired.ok) {
      report.skipped_lease += 1;
      continue;
    }

    let job = acquired.job;

    // --- Recover missing provider_job_id via deterministic Runware taskUUID ---
    if (!job.provider_job_id) {
      const recovered = await recoverMissingProviderJobId(env, repo, job, deps, report, nowIso);
      if (!recovered) continue;
      job = recovered;
    }

    if (
      job.reconciliation_status === 'manual_review' &&
      job.state === 'needs_reconciliation' &&
      !job.provider_job_id
    ) {
      report.manual_review += 1;
      emitGenerationEvent({
        event: 'generation_reconcile_required',
        task_id: job.task_id,
        attempt_id: job.attempt_id,
        outcome: 'manual_review',
      });
      continue;
    }

    const status = await deps.checkStatus(job.provider_job_id!);

    if (status.status === 'unknown' || status.status === 'not_found') {
      await repo.transitionState(job.id, 'needs_reconciliation', {
        lease_token: leaseToken,
        last_provider_state: status.rawStatus ?? status.status,
        reconciliation_status: 'needed',
        next_check_at: new Date(nowMs + 60_000).toISOString(),
      });
      continue;
    }

    if (status.status === 'failed') {
      const fail = await repo.transitionState(job.id, 'failed', {
        lease_token: leaseToken,
        last_error_class: 'PROVIDER_EXPLICIT_FAIL',
        completed_at: nowIso,
        reconciliation_status: 'resolved',
      });
      if (!fail.ok) continue;
      const task = await env.DB.prepare(`SELECT user_id FROM tasks WHERE id = ?`)
        .bind(job.task_id)
        .first<{ user_id: string }>();
      if (task) {
        await releaseCredits(env.DB, task.user_id, job.task_id);
        report.released += 1;
      }
      continue;
    }

    if (status.status === 'completed' || job.state === 'artifact_ready' || job.state === 'validating') {
      await harvestCompletedJob(env, repo, job, status, deps, report, {
        leaseToken,
        nowMs,
        nowIso,
      });
      continue;
    }

    // still processing — renew hold / recover from stalled
    if (job.state === 'stalled' && (status.status === 'processing' || status.status === 'progress')) {
      await repo.transitionState(job.id, 'provider_processing', {
        lease_token: leaseToken,
        bump_progress: true,
        progress_fingerprint: `reconcile|${status.status}|${status.progress ?? 0}`,
        reconciliation_status: 'none',
        next_check_at: new Date(nowMs + 60_000).toISOString(),
      });
      report.recovered += 1;
    } else if (status.status === 'processing' || status.status === 'progress') {
      await repo.transitionState(job.id, 'provider_processing', {
        lease_token: leaseToken,
        bump_progress: Boolean(status.progress),
        progress_fingerprint: `reconcile|${status.status}|${status.progress ?? 0}`,
        next_check_at: new Date(nowMs + 60_000).toISOString(),
      });
    }
  }

  const orphans = await env.DB.prepare(
    `SELECT tr.task_id AS task_id
     FROM task_reservations tr
     JOIN tasks t ON t.id = tr.task_id
     WHERE tr.status = 'reserved'
       AND t.status IN ('failed', 'cancelled', 'succeeded')
     LIMIT 50`,
  ).all<{ task_id: string }>();
  report.orphan_reservations = orphans.results?.length ?? 0;
  if (report.orphan_reservations > 0) {
    recordGenerationMetric({
      name: 'generation_orphan_reservation_total',
      value: report.orphan_reservations,
      labels: { outcome: 'orphan' },
    });
  }

  void loadOwnedReadyImageAsset;
  return report;
}

async function recoverMissingProviderJobId(
  env: Env,
  repo: ProviderJobRepository,
  job: ProviderJobRecord,
  deps: ReconcileDeps,
  report: ReconcileReport,
  nowIso: string,
): Promise<ProviderJobRecord | null> {
  const task = await env.DB.prepare(
    `SELECT status, user_id, source_id AS crew_id FROM tasks WHERE id = ?`,
  )
    .bind(job.task_id)
    .first<{ status: string; user_id: string; crew_id: string }>();

  const canLookup =
    job.state === 'submitting' ||
    job.state === 'needs_reconciliation' ||
    job.state === 'queued' ||
    job.state === 'provider_processing' ||
    job.state === 'degraded';

  if (canLookup && task && isPhotoRestylePilot(task.crew_id)) {
    const uuid = await photoRestyleTaskUUID(job.task_id);
    const status = await deps.checkStatus(uuid);

    if (status.status !== 'not_found' && status.status !== 'unknown') {
      const recovered = await repo.recoverProviderJobId(job.id, uuid, {
        last_error_class: 'UUID_LOOKUP_RECOVERED',
        now: nowIso,
        next_check_at: nowIso,
      });
      if (recovered.ok) {
        report.recovered += 1;
        emitGenerationEvent({
          event: 'generation_submitted',
          task_id: job.task_id,
          outcome: 'uuid_lookup_recovered',
        });
        return recovered.job;
      }
    }

    // Provider not found — hold, never blind resubmit / release
    await repo.transitionState(job.id, 'needs_reconciliation', {
      last_error_class: 'UUID_LOOKUP_NOT_FOUND',
      reconciliation_status: 'needed',
      next_check_at: new Date(Date.parse(nowIso) + 120_000).toISOString(),
    });
    if (status.status === 'not_found' || status.status === 'unknown') {
      report.manual_review += 1;
    }
    return null;
  }

  // Never submitted — only release if task cancelled/failed safely
  if (
    task &&
    (task.status === 'cancelled' || task.status === 'failed') &&
    mayReleaseReservation('cancelled')
  ) {
    await releaseCredits(env.DB, task.user_id, job.task_id);
    report.released += 1;
    emitGenerationEvent({
      event: 'generation_released',
      task_id: job.task_id,
      outcome: 'orphan_never_submitted',
    });
  }
  return null;
}

async function harvestCompletedJob(
  env: Env,
  repo: ProviderJobRepository,
  job: ProviderJobRecord,
  status: DurableStatusResult,
  deps: ReconcileDeps,
  report: ReconcileReport,
  ctx: { leaseToken: string; nowMs: number; nowIso: string },
): Promise<void> {
  const prev = job.state;
  if (prev === 'stalled' || prev === 'degraded' || prev === 'provider_processing') {
    report.late_completions += 1;
    recordGenerationMetric({
      name: 'generation_late_completion_total',
      value: 1,
      labels: { modality: 'image', provider: 'runware' },
    });
  }

  try {
    // CAS: only transition owner proceeds through artifact_ready → validating → succeeded
    let current = job;
    if (current.state !== 'artifact_ready' && current.state !== 'validating' && current.state !== 'succeeded') {
      const toReady = await repo.transitionState(current.id, 'artifact_ready', {
        lease_token: ctx.leaseToken,
        bump_progress: true,
        progress_fingerprint: 'artifact_ready',
        reconciliation_status: 'needed',
        next_check_at: ctx.nowIso,
        last_provider_state: status.rawStatus ?? status.status,
      });
      if (!toReady.ok) return; // lost CAS — reload/no-op
      current = toReady.job;
    }

    const toValidating = await repo.transitionState(current.id, 'validating', {
      lease_token: ctx.leaseToken,
    });
    if (!toValidating.ok) return; // another owner (Workflow) won
    current = toValidating.job;

    const task = await env.DB.prepare(
      `SELECT user_id, source_id AS crew_id FROM tasks WHERE id = ?`,
    )
      .bind(job.task_id)
      .first<{ user_id: string; crew_id: string }>();
    if (!task || !isPhotoRestylePilot(task.crew_id)) return;

    const art = await deps.fetchArtifact(
      job.provider_job_id!,
      status.artifactUrl ?? undefined,
    );
    const style = await deps.resolveStyle(job.task_id);
    const pack = await deps.continueLocal({
      bytes: art.bytes,
      taskId: job.task_id,
      costUsd: 0.02,
      style,
    });
    const actualCredits = await deps.resolveCaptureCredits(
      job.task_id,
      pack.actual_credits || 0,
    );
    const fin = await deps.finalize(job.task_id, task.user_id, {
      ...pack,
      actual_credits: actualCredits,
    });

    const done = await repo.transitionState(current.id, 'succeeded', {
      lease_token: ctx.leaseToken,
      completed_at: ctx.nowIso,
      reconciliation_status: 'resolved',
      bump_progress: true,
      progress_fingerprint: 'succeeded',
    });
    if (!done.ok) return;

    if (fin.captured) report.captured += 1;
    if (prev === 'stalled' || prev === 'degraded' || prev === 'artifact_ready') {
      report.recovered += 1;
    }
    emitGenerationEvent({
      event: 'generation_completed',
      task_id: job.task_id,
      outcome: 'late_harvest',
    });
  } catch (error) {
    await repo.transitionState(job.id, 'needs_reconciliation', {
      lease_token: ctx.leaseToken,
      last_error_class: 'LATE_HARVEST_FAILED',
      reconciliation_status: 'needed',
      next_check_at: new Date(ctx.nowMs + 60_000).toISOString(),
    });
    emitGenerationEvent({
      event: 'generation_reconcile_required',
      task_id: job.task_id,
      outcome: error instanceof Error ? error.message.slice(0, 80) : 'harvest_failed',
    });
  }
}

export async function cleanupOldProviderJobs(
  db: D1Database,
  opts: { older_than_iso: string; limit?: number },
): Promise<number> {
  const { results } = await db
    .prepare(
      `SELECT id FROM provider_jobs
       WHERE state = 'succeeded'
         AND completed_at IS NOT NULL
         AND completed_at < ?
       LIMIT ?`,
    )
    .bind(opts.older_than_iso, opts.limit ?? 100)
    .all<{ id: string }>();

  let deleted = 0;
  for (const row of results ?? []) {
    await db.prepare(`DELETE FROM provider_jobs WHERE id = ?`).bind(row.id).run();
    deleted += 1;
  }
  return deleted;
}
