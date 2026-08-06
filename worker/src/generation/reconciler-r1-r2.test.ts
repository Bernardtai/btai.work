/**
 * R1 due-scan + R2 persist/response-loss recovery — reconciler focused tests.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { createTaskReservation, getWallet, releaseCredits } from '../ledger/service';
import { createTestDatabase } from '../test/sqlite-db';
import type { Env } from '../env';
import {
  PHOTO_RESTYLE_STAGE_KEY,
  ProviderJobRepository,
  reconcileGenerationJobs,
  runPhotoRestyleDurableOrchestration,
  photoRestyleTaskUUID,
  type DurableStepRunner,
} from './index';

function fakeStepRunner(trace: string[]): DurableStepRunner {
  return {
    async do(name, _c, fn) {
      trace.push(`do:${name}`);
      return fn();
    },
    async sleep(name, ms) {
      trace.push(`sleep:${name}:${ms}`);
    },
  };
}

describe('R1 reconciler due-scan (no pre-seeded needed)', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let repo: ProviderJobRepository;
  let env: Env;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  beforeEach(async () => {
    db = await createTestDatabase(true);
    repo = new ProviderJobRepository(db);
    env = { DB: db, RUNWARE_API_KEY: 'test-key' } as Env;
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-due', 'test-user-1', 'crew', 'official.photo-restyle-size-pack', 1, 'running', ?, ?)`,
      )
      .bind(now, now)
      .run();
    await createTaskReservation(db, 'test-user-1', 'task-due', 3_339);
  });

  it('listDueJobs finds provider_processing with due next_check without reconciliation_status=needed', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const job = await repo.create({
      id: 'pj_due_proc',
      task_id: 'task-due',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'due-proc',
    });
    await repo.persistProviderJobId(job.id, 'prov-due-1', { submitted_at: past, now: past });
    await repo.transitionState(job.id, 'provider_processing', {
      next_check_at: past,
      reconciliation_status: 'none',
    });
    const row = await repo.getById(job.id);
    expect(row?.reconciliation_status).toBe('none');
    expect(row?.state).toBe('provider_processing');

    const due = await repo.listDueJobs(new Date().toISOString(), 20);
    expect(due.some((j) => j.id === job.id)).toBe(true);

    let captures = 0;
    const report = await reconcileGenerationJobs(
      env,
      { now_ms: Date.now() },
      {
        checkStatus: async () => ({
          status: 'completed',
          artifactUrl: 'https://example.invalid/a.png',
          rawStatus: 'success',
        }),
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        continueLocal: async () => ({
          restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
          sizes: [],
          size_count: 0,
          provider_cost_usd: 0.02,
          actual_credits: 3_339,
        }),
        finalize: async () => {
          captures += 1;
          const { captureCredits } = await import('../ledger/service');
          await captureCredits(db, 'test-user-1', 'task-due', 3_339);
          await db
            .prepare(`UPDATE tasks SET status = 'succeeded' WHERE id = 'task-due'`)
            .run();
          return { captured: true };
        },
        resolveStyle: async () => 'custom-style-from-quote',
        resolveCaptureCredits: async (_t, s) => s || 3_339,
      },
    );

    expect(report.captured).toBe(1);
    expect(captures).toBe(1);
    const after = await repo.getById(job.id);
    expect(after?.state).toBe('succeeded');
    const wallet = await getWallet(db, 'test-user-1');
    expect(wallet?.reserved_credits).toBe(0);
  });

  it('artifact_ready abandoned is auto-recovered by cron without needed-only handmade row', async () => {
    const past = new Date(Date.now() - 120_000).toISOString();
    const job = await repo.create({
      id: 'pj_art',
      task_id: 'task-due',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'due-art',
    });
    await repo.persistProviderJobId(job.id, 'prov-art-1', { submitted_at: past, now: past });
    await repo.transitionState(job.id, 'provider_processing', { now: past });
    // Production Workflow sets artifact_ready + needed + due next_check together.
    await repo.transitionState(job.id, 'artifact_ready', {
      bump_progress: true,
      progress_fingerprint: 'artifact_ready',
      reconciliation_status: 'needed',
      next_check_at: past,
    });

    let captures = 0;
    const report = await reconcileGenerationJobs(
      env,
      { now_ms: Date.now() },
      {
        checkStatus: async () => ({
          status: 'completed',
          artifactUrl: 'https://example.invalid/b.png',
          rawStatus: 'success',
        }),
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        continueLocal: async () => ({
          restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
          sizes: [],
          size_count: 0,
          provider_cost_usd: 0.02,
          actual_credits: 100,
        }),
        finalize: async (_taskId, _userId, pack) => {
          captures += 1;
          expect(pack.actual_credits).toBeGreaterThan(0);
          const { captureCredits } = await import('../ledger/service');
          await captureCredits(db, 'test-user-1', 'task-due', pack.actual_credits);
          await db
            .prepare(`UPDATE tasks SET status = 'succeeded' WHERE id = 'task-due'`)
            .run();
          return { captured: true };
        },
        resolveStyle: async () => 'from-quote',
        resolveCaptureCredits: async (taskId, suggested) => {
          const row = await db
            .prepare(`SELECT reserved_credits FROM task_reservations WHERE task_id = ?`)
            .bind(taskId)
            .first<{ reserved_credits: number }>();
          return Number(row?.reserved_credits ?? suggested);
        },
      },
    );

    expect(report.captured).toBe(1);
    expect(captures).toBe(1);
    expect((await repo.getById(job.id))?.state).toBe('succeeded');
  });

  it('active unexpired foreign lease is skipped', async () => {
    const future = new Date(Date.now() + 600_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();
    const job = await repo.create({
      id: 'pj_lease',
      task_id: 'task-due',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'lease-skip',
    });
    await repo.persistProviderJobId(job.id, 'prov-lease', { submitted_at: past, now: past });
    await repo.transitionState(job.id, 'provider_processing', { next_check_at: past });
    await db
      .prepare(
        `UPDATE provider_jobs SET lease_owner = ?, lease_token = ?, lease_expires_at = ? WHERE id = ?`,
      )
      .bind('workflow-owner', 'wf-token', future, job.id)
      .run();

    let checks = 0;
    const report = await reconcileGenerationJobs(
      env,
      { now_ms: Date.now() },
      {
        checkStatus: async () => {
          checks += 1;
          return { status: 'completed', rawStatus: 'success' };
        },
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        continueLocal: async () => {
          throw new Error('should not continue');
        },
        finalize: async () => {
          throw new Error('should not finalize');
        },
        resolveStyle: async () => 'x',
        resolveCaptureCredits: async (_t, s) => s,
      },
    );
    expect(report.skipped_lease).toBeGreaterThanOrEqual(1);
    expect(checks).toBe(0);
    expect((await repo.getById(job.id))?.state).toBe('provider_processing');
  });
});

describe('R2 submit persist fail / response-loss recovery', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let repo: ProviderJobRepository;
  let env: Env;
  const png = new Uint8Array([1, 2, 3, 4]);

  beforeEach(async () => {
    db = await createTestDatabase(true);
    repo = new ProviderJobRepository(db);
    env = { DB: db, RUNWARE_API_KEY: 'test-key' } as Env;
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-r2', 'test-user-1', 'crew', 'official.photo-restyle-size-pack', 1, 'queued', ?, ?)`,
      )
      .bind(now, now)
      .run();
    await createTaskReservation(db, 'test-user-1', 'task-r2', 2_500);
  });

  it('submit provider success → persist CAS fail → recover id → cron harvests once', async () => {
    let submits = 0;
    let captures = 0;
    let releases = 0;
    const knownId = await photoRestyleTaskUUID('task-r2');
    const trace: string[] = [];

    repo.persistProviderJobId = async () => ({ ok: false, reason: 'cas_lost' });

    await expect(
      runPhotoRestyleDurableOrchestration(fakeStepRunner(trace), {
        repo,
        taskId: 'task-r2',
        attemptId: 'a1',
        userId: 'test-user-1',
        workflowInstanceId: 'gen-task-r2-a1',
        leaseToken: 'lease-r2',
        style: 'neon',
        now: () => Date.now(),
        markTaskRunning: async () => {
          await db.prepare(`UPDATE tasks SET status = 'running' WHERE id = 'task-r2'`).run();
        },
        submit: async () => {
          submits += 1;
          return { providerJobId: knownId, immediateCompleted: false };
        },
        checkStatus: async () => {
          throw new Error('workflow should not poll after persist fail');
        },
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        storeArtifactBytes: async () => ({ storage_key: 's' }),
        loadArtifactBytes: async () => png,
        continueLocal: async () => {
          throw new Error('no continue in workflow');
        },
        finalize: async () => {
          throw new Error('no finalize in workflow');
        },
        releaseOnFail: async () => {
          releases += 1;
          await releaseCredits(db, 'test-user-1', 'task-r2');
        },
      }),
    ).rejects.toThrow(/PERSIST_PROVIDER_JOB_ID_RECOVERED/);

    expect(submits).toBe(1);
    const mid = await repo.getByTaskAttemptStage('task-r2', 'a1', PHOTO_RESTYLE_STAGE_KEY);
    expect(mid?.provider_job_id).toBe(knownId);
    expect(mid?.reconciliation_status).toBe('needed');

    await db
      .prepare(
        `UPDATE provider_jobs SET lease_expires_at = ?, next_check_at = ? WHERE id = ?`,
      )
      .bind(
        new Date(Date.now() - 1000).toISOString(),
        new Date(Date.now() - 1000).toISOString(),
        mid!.id,
      )
      .run();

    // Restore real persist for reconciler recover path
    const fresh = new ProviderJobRepository(db);

    const report = await reconcileGenerationJobs(
      { ...env, DB: db },
      { now_ms: Date.now() },
      {
        checkStatus: async (id) => {
          expect(id).toBe(knownId);
          return {
            status: 'completed',
            artifactUrl: 'https://example.invalid/r2.png',
            rawStatus: 'success',
          };
        },
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        continueLocal: async ({ style }) => {
          expect(style).toBeTruthy();
          return {
            restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
            sizes: [],
            size_count: 0,
            provider_cost_usd: 0.02,
            actual_credits: 2_500,
          };
        },
        finalize: async () => {
          captures += 1;
          const { captureCredits } = await import('../ledger/service');
          await captureCredits(db, 'test-user-1', 'task-r2', 2_500);
          await db.prepare(`UPDATE tasks SET status = 'succeeded' WHERE id = 'task-r2'`).run();
          return { captured: true };
        },
        resolveStyle: async () => 'neon',
        resolveCaptureCredits: async (taskId) => {
          const row = await db
            .prepare(`SELECT reserved_credits FROM task_reservations WHERE task_id = ?`)
            .bind(taskId)
            .first<{ reserved_credits: number }>();
          return Number(row?.reserved_credits ?? 0);
        },
      },
    );
    void fresh;

    expect(submits).toBe(1);
    expect(captures).toBe(1);
    expect(releases).toBe(0);
    expect(report.captured).toBe(1);
    expect(report.released).toBe(0);
  });

  it('response-loss: no provider_job_id → deterministic UUID checkOnce recovers without resubmit', async () => {
    const uuid = await photoRestyleTaskUUID('task-r2');
    const past = new Date(Date.now() - 60_000).toISOString();
    const job = await repo.create({
      id: 'pj_loss',
      task_id: 'task-r2',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'loss-key',
    });
    await repo.transitionState(job.id, 'submitting', {
      next_check_at: past,
      reconciliation_status: 'needed',
    });
    expect((await repo.getById(job.id))?.provider_job_id).toBeNull();

    let captures = 0;
    const report = await reconcileGenerationJobs(
      env,
      { now_ms: Date.now() },
      {
        checkStatus: async (id) => {
          expect(id).toBe(uuid);
          return {
            status: 'completed',
            artifactUrl: 'https://example.invalid/loss.png',
            rawStatus: 'success',
          };
        },
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        continueLocal: async () => ({
          restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
          sizes: [],
          size_count: 0,
          provider_cost_usd: 0.02,
          actual_credits: 2_500,
        }),
        finalize: async () => {
          captures += 1;
          const { captureCredits } = await import('../ledger/service');
          await captureCredits(db, 'test-user-1', 'task-r2', 2_500);
          await db.prepare(`UPDATE tasks SET status = 'succeeded' WHERE id = 'task-r2'`).run();
          return { captured: true };
        },
        resolveStyle: async () => 'default-ok',
        resolveCaptureCredits: async (_t, s) => s || 2_500,
      },
    );

    expect(captures).toBe(1);
    expect(report.captured).toBe(1);
    expect(report.recovered).toBeGreaterThanOrEqual(1);
    const after = await repo.getById(job.id);
    expect(after?.provider_job_id).toBe(uuid);
    expect(after?.state).toBe('succeeded');
  });

  it('UUID lookup not_found keeps hold — no release, no resubmit', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const job = await repo.create({
      id: 'pj_nf',
      task_id: 'task-r2',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'nf-key',
    });
    await repo.transitionState(job.id, 'needs_reconciliation', {
      next_check_at: past,
      reconciliation_status: 'needed',
    });

    const walletBefore = await getWallet(db, 'test-user-1');
    const report = await reconcileGenerationJobs(
      env,
      { now_ms: Date.now() },
      {
        checkStatus: async () => ({ status: 'not_found', rawStatus: 'empty' }),
        fetchArtifact: async () => {
          throw new Error('no fetch');
        },
        continueLocal: async () => {
          throw new Error('no continue');
        },
        finalize: async () => {
          throw new Error('no finalize');
        },
        resolveStyle: async () => 'x',
        resolveCaptureCredits: async (_t, s) => s,
      },
    );

    expect(report.released).toBe(0);
    expect(report.captured).toBe(0);
    const walletAfter = await getWallet(db, 'test-user-1');
    expect(walletAfter?.reserved_credits).toBe(walletBefore?.reserved_credits);
    const after = await repo.getById(job.id);
    expect(after?.state).toBe('needs_reconciliation');
    expect(after?.provider_job_id).toBeNull();
  });
});
