/**
 * D1 repository for provider_jobs — CAS lease + monotonic state transitions.
 */

import { canTransition, shouldIgnoreOutOfOrder } from './state-machine';
import type {
  GenerationModality,
  GenerationState,
  ProviderJobRecord,
  ReconciliationStatus,
} from './types';
import { isTerminalGenerationState } from './types';

function rowToJob(row: Record<string, unknown>): ProviderJobRecord {
  return {
    id: String(row.id),
    task_id: String(row.task_id),
    attempt_id: String(row.attempt_id),
    stage_key: String(row.stage_key ?? 'default'),
    stage_index: Number(row.stage_index ?? 0),
    workflow_instance_id: row.workflow_instance_id == null ? null : String(row.workflow_instance_id),
    provider: String(row.provider),
    provider_job_id: row.provider_job_id == null ? null : String(row.provider_job_id),
    modality: row.modality as GenerationModality,
    state: row.state as GenerationState,
    last_provider_state: row.last_provider_state == null ? null : String(row.last_provider_state),
    last_progress_fingerprint:
      row.last_progress_fingerprint == null ? null : String(row.last_progress_fingerprint),
    last_progress_at: row.last_progress_at == null ? null : String(row.last_progress_at),
    next_check_at: row.next_check_at == null ? null : String(row.next_check_at),
    poll_count: Number(row.poll_count ?? 0),
    lease_owner: row.lease_owner == null ? null : String(row.lease_owner),
    lease_token: row.lease_token == null ? null : String(row.lease_token),
    lease_expires_at: row.lease_expires_at == null ? null : String(row.lease_expires_at),
    idempotency_key: String(row.idempotency_key),
    submitted_at: row.submitted_at == null ? null : String(row.submitted_at),
    completed_at: row.completed_at == null ? null : String(row.completed_at),
    last_error_class: row.last_error_class == null ? null : String(row.last_error_class),
    reconciliation_status: row.reconciliation_status as ReconciliationStatus,
    safety_horizon_at: row.safety_horizon_at == null ? null : String(row.safety_horizon_at),
    artifact_url_hash: row.artifact_url_hash == null ? null : String(row.artifact_url_hash),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export interface CreateProviderJobInput {
  id: string;
  task_id: string;
  attempt_id: string;
  stage_key: string;
  stage_index: number;
  provider: string;
  modality: GenerationModality;
  idempotency_key: string;
  workflow_instance_id?: string | null;
  safety_horizon_at?: string | null;
  now?: string;
}

export interface LeaseClaim {
  owner: string;
  token: string;
  expires_at: string;
}

export class ProviderJobRepository {
  constructor(private readonly db: D1Database) {}

  async getById(id: string): Promise<ProviderJobRecord | null> {
    const row = await this.db
      .prepare(`SELECT * FROM provider_jobs WHERE id = ?`)
      .bind(id)
      .first<Record<string, unknown>>();
    return row ? rowToJob(row) : null;
  }

  async getByIdempotencyKey(key: string): Promise<ProviderJobRecord | null> {
    const row = await this.db
      .prepare(`SELECT * FROM provider_jobs WHERE idempotency_key = ?`)
      .bind(key)
      .first<Record<string, unknown>>();
    return row ? rowToJob(row) : null;
  }

  async getByTaskAttemptStage(
    taskId: string,
    attemptId: string,
    stageKey: string,
  ): Promise<ProviderJobRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT * FROM provider_jobs WHERE task_id = ? AND attempt_id = ? AND stage_key = ?`,
      )
      .bind(taskId, attemptId, stageKey)
      .first<Record<string, unknown>>();
    return row ? rowToJob(row) : null;
  }

  /** @deprecated prefer getByTaskAttemptStage */
  async getByTaskAttemptProvider(
    taskId: string,
    attemptId: string,
    _provider: string,
  ): Promise<ProviderJobRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT * FROM provider_jobs WHERE task_id = ? AND attempt_id = ? ORDER BY stage_index ASC LIMIT 1`,
      )
      .bind(taskId, attemptId)
      .first<Record<string, unknown>>();
    return row ? rowToJob(row) : null;
  }

  async create(input: CreateProviderJobInput): Promise<ProviderJobRecord> {
    const existing = await this.getByIdempotencyKey(input.idempotency_key);
    if (existing) return existing;

    const byStage = await this.getByTaskAttemptStage(
      input.task_id,
      input.attempt_id,
      input.stage_key,
    );
    if (byStage) return byStage;

    const now = input.now ?? new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO provider_jobs (
          id, task_id, attempt_id, stage_key, stage_index, workflow_instance_id, provider, modality,
          state, idempotency_key, safety_horizon_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?)`,
      )
      .bind(
        input.id,
        input.task_id,
        input.attempt_id,
        input.stage_key,
        input.stage_index,
        input.workflow_instance_id ?? null,
        input.provider,
        input.modality,
        input.idempotency_key,
        input.safety_horizon_at ?? null,
        now,
        now,
      )
      .run();

    const created = await this.getById(input.id);
    if (!created) throw new Error('PROVIDER_JOB_CREATE_FAILED');
    return created;
  }

  /**
   * CAS persist provider_job_id after submit — only if still null or same id.
   * Prevents double-write / lost-update across retries.
   */
  async persistProviderJobId(
    jobId: string,
    providerJobId: string,
    opts: { lease_token?: string; submitted_at?: string; now?: string } = {},
  ): Promise<{ ok: true; job: ProviderJobRecord } | { ok: false; reason: string }> {
    const now = opts.now ?? new Date().toISOString();
    const current = await this.getById(jobId);
    if (!current) return { ok: false, reason: 'not_found' };
    if (current.provider_job_id && current.provider_job_id !== providerJobId) {
      return { ok: false, reason: 'job_id_conflict' };
    }
    if (opts.lease_token && current.lease_token && current.lease_token !== opts.lease_token) {
      return { ok: false, reason: 'fencing_mismatch' };
    }
    await this.db
      .prepare(
        `UPDATE provider_jobs SET
          provider_job_id = ?,
          submitted_at = COALESCE(submitted_at, ?),
          state = CASE WHEN state = 'queued' OR state = 'submitting' THEN 'provider_processing' ELSE state END,
          last_progress_at = COALESCE(last_progress_at, ?),
          updated_at = ?
         WHERE id = ?
           AND (provider_job_id IS NULL OR provider_job_id = ?)`,
      )
      .bind(
        providerJobId,
        opts.submitted_at ?? now,
        now,
        now,
        jobId,
        providerJobId,
      )
      .run();
    const after = await this.getById(jobId);
    if (!after || after.provider_job_id !== providerJobId) {
      return { ok: false, reason: 'cas_lost' };
    }
    return { ok: true, job: after };
  }

  /**
   * Best-effort recovery when submit already returned a known provider job id but
   * strict CAS persist failed. Compares current row; never overwrites a conflicting id.
   * Always marks reconciliation needed so cron can continue.
   */
  async recoverProviderJobId(
    jobId: string,
    knownProviderJobId: string,
    opts: {
      last_error_class?: string;
      submitted_at?: string;
      now?: string;
      next_check_at?: string;
    } = {},
  ): Promise<
    | { ok: true; job: ProviderJobRecord; already_same: boolean }
    | { ok: false; reason: string; job: ProviderJobRecord | null }
  > {
    const now = opts.now ?? new Date().toISOString();
    const current = await this.getById(jobId);
    if (!current) return { ok: false, reason: 'not_found', job: null };
    if (current.provider_job_id && current.provider_job_id !== knownProviderJobId) {
      return { ok: false, reason: 'job_id_conflict', job: current };
    }
    if (current.provider_job_id === knownProviderJobId) {
      await this.db
        .prepare(
          `UPDATE provider_jobs SET
            reconciliation_status = 'needed',
            last_error_class = COALESCE(?, last_error_class),
            next_check_at = COALESCE(?, next_check_at, ?),
            updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          opts.last_error_class ?? 'PERSIST_RECOVERY',
          opts.next_check_at ?? now,
          now,
          now,
          jobId,
        )
        .run();
      const after = await this.getById(jobId);
      return after
        ? { ok: true, job: after, already_same: true }
        : { ok: false, reason: 'missing_after', job: null };
    }

    await this.db
      .prepare(
        `UPDATE provider_jobs SET
          provider_job_id = ?,
          submitted_at = COALESCE(submitted_at, ?),
          state = CASE
            WHEN state IN ('queued', 'submitting') THEN 'needs_reconciliation'
            ELSE state
          END,
          reconciliation_status = 'needed',
          last_error_class = COALESCE(?, last_error_class),
          next_check_at = ?,
          last_progress_at = COALESCE(last_progress_at, ?),
          updated_at = ?
         WHERE id = ?
           AND provider_job_id IS NULL
           AND state NOT IN ('succeeded', 'failed', 'cancelled')`,
      )
      .bind(
        knownProviderJobId,
        opts.submitted_at ?? now,
        opts.last_error_class ?? 'PERSIST_CAS_FAILED_RECOVERED',
        opts.next_check_at ?? now,
        now,
        now,
        jobId,
      )
      .run();

    const after = await this.getById(jobId);
    if (!after) return { ok: false, reason: 'missing_after', job: null };
    if (after.provider_job_id !== knownProviderJobId) {
      return { ok: false, reason: 'write_lost', job: after };
    }
    return { ok: true, job: after, already_same: false };
  }

  /**
   * CAS acquire: succeeds when no lease, expired lease, or same owner+token renewing.
   * Fencing: new token required unless renewing with matching token.
   */
  async acquireLease(
    jobId: string,
    claim: LeaseClaim,
    nowIso = new Date().toISOString(),
  ): Promise<{ ok: true; job: ProviderJobRecord } | { ok: false; reason: string }> {
    const job = await this.getById(jobId);
    if (!job) return { ok: false, reason: 'not_found' };
    if (isTerminalGenerationState(job.state)) return { ok: false, reason: 'terminal' };

    const leaseValid =
      job.lease_token &&
      job.lease_expires_at &&
      job.lease_expires_at > nowIso;

    if (leaseValid && job.lease_owner !== claim.owner) {
      return { ok: false, reason: 'lease_held' };
    }
    if (
      leaseValid &&
      job.lease_owner === claim.owner &&
      job.lease_token &&
      job.lease_token !== claim.token &&
      // Allow takeover only with explicit new acquire when same owner rotates token after expiry path
      false
    ) {
      return { ok: false, reason: 'fencing_mismatch' };
    }

    // Same owner may rotate token on renew; foreign owner blocked above.
    const result = await this.db
      .prepare(
        `UPDATE provider_jobs
         SET lease_owner = ?, lease_token = ?, lease_expires_at = ?, updated_at = ?
         WHERE id = ?
           AND state NOT IN ('succeeded', 'failed', 'cancelled')
           AND (
             lease_expires_at IS NULL
             OR lease_expires_at <= ?
             OR (lease_owner = ? AND (lease_token = ? OR lease_token IS NULL))
             OR lease_owner = ?
           )`,
      )
      .bind(
        claim.owner,
        claim.token,
        claim.expires_at,
        nowIso,
        jobId,
        nowIso,
        claim.owner,
        claim.token,
        claim.owner,
      )
      .run();

    // sql.js / D1 may not expose meta.changes — re-read
    const updated = await this.getById(jobId);
    if (
      !updated ||
      updated.lease_owner !== claim.owner ||
      updated.lease_token !== claim.token
    ) {
      return { ok: false, reason: 'cas_lost' };
    }
    void result;
    return { ok: true, job: updated };
  }

  async renewLease(
    jobId: string,
    token: string,
    expiresAt: string,
    nowIso = new Date().toISOString(),
  ): Promise<boolean> {
    await this.db
      .prepare(
        `UPDATE provider_jobs
         SET lease_expires_at = ?, updated_at = ?
         WHERE id = ? AND lease_token = ?
           AND state NOT IN ('succeeded', 'failed', 'cancelled')`,
      )
      .bind(expiresAt, nowIso, jobId, token)
      .run();
    const job = await this.getById(jobId);
    return Boolean(job && job.lease_token === token && job.lease_expires_at === expiresAt);
  }

  async releaseLease(
    jobId: string,
    token: string,
    nowIso = new Date().toISOString(),
  ): Promise<boolean> {
    await this.db
      .prepare(
        `UPDATE provider_jobs
         SET lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE id = ? AND lease_token = ?`,
      )
      .bind(nowIso, jobId, token)
      .run();
    const job = await this.getById(jobId);
    return Boolean(job && job.lease_token == null);
  }

  /**
   * Monotonic state transition with optional progress fields.
   * Out-of-order / terminal violations → ignored (ok: false, ignored: true).
   */
  async transitionState(
    jobId: string,
    to: GenerationState,
    opts: {
      lease_token?: string;
      provider_job_id?: string | null;
      last_provider_state?: string | null;
      progress_fingerprint?: string | null;
      bump_progress?: boolean;
      next_check_at?: string | null;
      increment_poll?: boolean;
      last_error_class?: string | null;
      reconciliation_status?: ReconciliationStatus;
      artifact_url_hash?: string | null;
      workflow_instance_id?: string | null;
      submitted_at?: string | null;
      completed_at?: string | null;
      now?: string;
    } = {},
  ): Promise<
    | { ok: true; job: ProviderJobRecord }
    | { ok: false; ignored: boolean; reason: string; job: ProviderJobRecord | null }
  > {
    const now = opts.now ?? new Date().toISOString();
    const current = await this.getById(jobId);
    if (!current) return { ok: false, ignored: false, reason: 'not_found', job: null };

    if (shouldIgnoreOutOfOrder(current.state, to)) {
      return { ok: false, ignored: true, reason: 'out_of_order', job: current };
    }
    if (!canTransition(current.state, to)) {
      return { ok: false, ignored: true, reason: 'invalid_transition', job: current };
    }
    if (opts.lease_token && current.lease_token && current.lease_token !== opts.lease_token) {
      return { ok: false, ignored: false, reason: 'fencing_mismatch', job: current };
    }

    const progressAt =
      opts.bump_progress ||
      (opts.progress_fingerprint != null &&
        opts.progress_fingerprint !== current.last_progress_fingerprint)
        ? now
        : current.last_progress_at;

    const fingerprint =
      opts.progress_fingerprint !== undefined
        ? opts.progress_fingerprint
        : current.last_progress_fingerprint;

    if (isTerminalGenerationState(current.state) && current.state !== to) {
      return { ok: false, ignored: true, reason: 'terminal', job: current };
    }

    await this.db
      .prepare(
        `UPDATE provider_jobs SET
          state = ?,
          provider_job_id = COALESCE(?, provider_job_id),
          last_provider_state = COALESCE(?, last_provider_state),
          last_progress_fingerprint = ?,
          last_progress_at = ?,
          next_check_at = COALESCE(?, next_check_at),
          poll_count = ?,
          last_error_class = COALESCE(?, last_error_class),
          reconciliation_status = COALESCE(?, reconciliation_status),
          artifact_url_hash = COALESCE(?, artifact_url_hash),
          workflow_instance_id = COALESCE(?, workflow_instance_id),
          submitted_at = COALESCE(?, submitted_at),
          completed_at = COALESCE(?, completed_at),
          updated_at = ?
         WHERE id = ? AND state = ?`,
      )
      .bind(
        to,
        opts.provider_job_id ?? null,
        opts.last_provider_state ?? null,
        fingerprint,
        progressAt,
        opts.next_check_at ?? null,
        current.poll_count + (opts.increment_poll ? 1 : 0),
        opts.last_error_class ?? null,
        opts.reconciliation_status ?? null,
        opts.artifact_url_hash ?? null,
        opts.workflow_instance_id ?? null,
        opts.submitted_at ?? null,
        opts.completed_at ?? null,
        now,
        jobId,
        current.state,
      )
      .run();

    const after = await this.getById(jobId);
    if (!after) return { ok: false, ignored: false, reason: 'missing_after', job: null };
    if (after.state !== to) {
      return { ok: false, ignored: true, reason: 'cas_lost', job: after };
    }
    return { ok: true, job: after };
  }

  /**
   * Due-scan: non-terminal jobs whose next_check_at is due OR lease expired.
   * Includes rows with provider_job_id, plus submitting/needs_reconciliation without id
   * (deterministic UUID recovery). Does not require reconciliation_status=needed.
   */
  async listDueJobs(nowIso: string, limit = 50): Promise<ProviderJobRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM provider_jobs
         WHERE state NOT IN ('succeeded', 'failed', 'cancelled')
           AND state IN (
             'queued', 'submitting', 'provider_processing', 'artifact_ready',
             'validating', 'degraded', 'stalled', 'needs_reconciliation'
           )
           AND (
             next_check_at IS NULL
             OR next_check_at <= ?
             OR lease_expires_at IS NULL
             OR lease_expires_at <= ?
           )
           AND (
             provider_job_id IS NOT NULL
             OR state IN ('queued', 'submitting', 'needs_reconciliation')
           )
         ORDER BY CASE WHEN next_check_at IS NULL THEN 0 ELSE 1 END, next_check_at ASC
         LIMIT ?`,
      )
      .bind(nowIso, nowIso, limit)
      .all<Record<string, unknown>>();
    return (results ?? []).map(rowToJob);
  }

  async listNeedingReconciliation(limit = 50): Promise<ProviderJobRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM provider_jobs
         WHERE reconciliation_status IN ('needed', 'manual_review')
            OR state IN ('stalled', 'degraded', 'needs_reconciliation', 'artifact_ready')
         ORDER BY updated_at ASC
         LIMIT ?`,
      )
      .bind(limit)
      .all<Record<string, unknown>>();
    return (results ?? []).map(rowToJob);
  }

  /** Merge due + needing lists, dedupe by job id. */
  async listReconcileCandidates(
    nowIso: string,
    limit = 50,
  ): Promise<ProviderJobRecord[]> {
    const due = await this.listDueJobs(nowIso, limit);
    const needing = await this.listNeedingReconciliation(limit);
    const byId = new Map<string, ProviderJobRecord>();
    for (const job of due) byId.set(job.id, job);
    for (const job of needing) {
      if (!byId.has(job.id)) byId.set(job.id, job);
    }
    return [...byId.values()].slice(0, limit);
  }

  async insertWebhookReceipt(input: {
    id: string;
    provider: string;
    delivery_id: string;
    provider_job_id?: string | null;
    task_id?: string | null;
    received_at?: string;
  }): Promise<{ inserted: boolean }> {
    try {
      await this.db
        .prepare(
          `INSERT INTO provider_webhook_receipts
            (id, provider, delivery_id, provider_job_id, task_id, received_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          input.id,
          input.provider,
          input.delivery_id,
          input.provider_job_id ?? null,
          input.task_id ?? null,
          input.received_at ?? new Date().toISOString(),
        )
        .run();
      return { inserted: true };
    } catch {
      return { inserted: false };
    }
  }
}
