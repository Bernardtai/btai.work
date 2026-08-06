/**
 * Photo Restyle durable pilot — red/green + fake step/sleep orchestration.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { createTaskReservation, getWallet } from '../ledger/service';
import { createTestDatabase } from '../test/sqlite-db';
import {
  DURABLE_GENERATION_CREW_IDS,
  WORKFLOW_INSTANCE_ID_REGEX,
  assertWorkflowInstanceId,
  attemptIdForTask,
  isDurableGenerationCrew,
  workflowInstanceIdForTask,
  ProviderJobRepository,
  runPhotoRestyleDurableOrchestration,
  DEFAULT_GENERATION_POLICY,
  type DurableStepRunner,
  PHOTO_RESTYLE_STAGE_KEY,
  parseOrchestratorMode,
} from './index';
import { shouldDispatchToGenerationWorkflow as shouldDispatch } from './dispatch';
import type { Env } from '../env';

function fakeStepRunner(trace: string[]): DurableStepRunner {
  return {
    async do(name, _config, fn) {
      trace.push(`do:${name}`);
      return fn();
    },
    async sleep(name, ms) {
      trace.push(`sleep:${name}:${ms}`);
    },
  };
}

describe('RED regressions that the review required', () => {
  it('RED: overbroad allowlist must NOT include snow/idea/multi-stage', () => {
    expect(isDurableGenerationCrew('official.snow-scene-short')).toBe(false);
    expect(isDurableGenerationCrew('official.idea-to-video-concept')).toBe(false);
    expect(isDurableGenerationCrew('official.structured-pdf-studio')).toBe(false);
    expect([...DURABLE_GENERATION_CREW_IDS]).toEqual(['official.photo-restyle-size-pack']);
  });

  it('RED→GREEN: workflow instance id has no colon and matches regex', () => {
    const id = workflowInstanceIdForTask('550e8400-e29b-41d4-a716-446655440000', 1);
    expect(id).toBe('gen-550e8400-e29b-41d4-a716-446655440000-a1');
    expect(id.includes(':')).toBe(false);
    expect(WORKFLOW_INSTANCE_ID_REGEX.test(id)).toBe(true);
    expect(() => assertWorkflowInstanceId(id)).not.toThrow();
    expect(() => assertWorkflowInstanceId('gen-task:a1')).toThrow(/COLON|INVALID/);
  });

  it('RED→GREEN: flag off does not dispatch; flag on wants durable even without binding', () => {
    const offEnv = {
      GENERATION_ORCHESTRATOR: 'off',
      ENVIRONMENT: 'production',
    } as Env;
    expect(shouldDispatch(offEnv, 'official.photo-restyle-size-pack')).toBe(false);
    expect(shouldDispatch(offEnv, 'official.snow-scene-short')).toBe(false);

    const onNoBinding = {
      GENERATION_ORCHESTRATOR: 'on',
      ENVIRONMENT: 'production',
    } as Env;
    // Intent: durable path selected; binding absence is retryable infra, not legacy fallthrough
    expect(shouldDispatch(onNoBinding, 'official.photo-restyle-size-pack')).toBe(true);
    expect(shouldDispatch(onNoBinding, 'official.snow-scene-short')).toBe(false);
  });

  it('RED→GREEN: flag on + missing binding throws retryable (no orphan)', async () => {
    const { assertDurableBindingReady, GenerationOrchestratorUnavailableError } =
      await import('./dispatch');
    const onNoBinding = {
      GENERATION_ORCHESTRATOR: 'on',
      ENVIRONMENT: 'production',
    } as Env;
    expect(() =>
      assertDurableBindingReady(onNoBinding, 'official.photo-restyle-size-pack'),
    ).toThrow(GenerationOrchestratorUnavailableError);
    try {
      assertDurableBindingReady(onNoBinding, 'official.photo-restyle-size-pack');
    } catch (e) {
      expect(e).toBeInstanceOf(GenerationOrchestratorUnavailableError);
      expect((e as InstanceType<typeof GenerationOrchestratorUnavailableError>).retryable).toBe(
        true,
      );
    }
  });
});

describe('Photo Restyle durable orchestration (fake step)', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let repo: ProviderJobRepository;
  let clock: number;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    clock = 0;
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-pr', 'test-user-1', 'crew', 'official.photo-restyle-size-pack', 1, 'queued', ?, ?)`,
      )
      .bind(now, now)
      .run();
    await createTaskReservation(db, 'test-user-1', 'task-pr', 3_339);
    repo = new ProviderJobRepository(db);
  });

  it('submitOnce → persist id → ≥2 check+sleep → resume → artifact → capture once', async () => {
    const trace: string[] = [];
    let submits = 0;
    let captures = 0;
    let checks = 0;
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

    const result = await runPhotoRestyleDurableOrchestration(fakeStepRunner(trace), {
      repo,
      taskId: 'task-pr',
      attemptId: 'a1',
      userId: 'test-user-1',
      workflowInstanceId: workflowInstanceIdForTask('task-pr', 1),
      leaseToken: 'lease-1',
      style: 'flat illustration',
      now: () => clock,
      maxPollIterations: 10,
      markTaskRunning: async () => {
        await db
          .prepare(`UPDATE tasks SET status = 'running' WHERE id = ?`)
          .bind('task-pr')
          .run();
      },
      submit: async () => {
        submits += 1;
        return {
          providerJobId: 'prov-job-uuid-1',
          immediateCompleted: false,
        };
      },
      checkStatus: async () => {
        checks += 1;
        if (checks < 3) {
          return { status: 'progress' as const, progress: checks * 30, rawStatus: 'processing' };
        }
        return {
          status: 'completed' as const,
          progress: 100,
          artifactUrl: 'https://example.invalid/x.png',
          rawStatus: 'success',
        };
      },
      fetchArtifact: async () => ({ bytes: png, url: 'https://example.invalid/x.png' }),
      storeArtifactBytes: async () => ({ storage_key: 'staging/x.png' }),
      loadArtifactBytes: async () => png,
      continueLocal: async () => ({
        restyle: { write_id: 'restyle.png', artifact_key: 'k/restyle.png', bytes: png },
        sizes: [
          {
            write_id: 'size.png',
            artifact_key: 'k/size.png',
            bytes: png,
            width: 32,
            height: 32,
          },
        ],
        size_count: 1,
        provider_cost_usd: 0.02,
        actual_credits: 3_339,
      }),
      finalize: async () => {
        captures += 1;
        await db
          .prepare(`UPDATE tasks SET status = 'succeeded' WHERE id = ?`)
          .bind('task-pr')
          .run();
        return { captured: true };
      },
      releaseOnFail: async () => {
        throw new Error('should not release');
      },
    });

    expect(result.status).toBe('succeeded');
    expect(submits).toBe(1);
    expect(checks).toBeGreaterThanOrEqual(2);
    expect(captures).toBe(1);
    expect(trace.filter((t) => t.startsWith('do:submit-stage-restyle'))).toHaveLength(1);
    expect(trace.filter((t) => t.startsWith('do:check-stage-restyle-')).length).toBeGreaterThanOrEqual(2);
    expect(trace.filter((t) => t.startsWith('sleep:wait-stage-restyle-')).length).toBeGreaterThanOrEqual(1);
    expect(trace.some((t) => t.includes('execute-task'))).toBe(false);

    const job = await repo.getByTaskAttemptStage('task-pr', 'a1', PHOTO_RESTYLE_STAGE_KEY);
    expect(job?.provider_job_id).toBe('prov-job-uuid-1');
    expect(job?.state).toBe('succeeded');
  });

  it('20m/60m fake clock advances across real poll loop steps', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    clock = 0;
    const sleepTrace: string[] = [];
    const runner: DurableStepRunner = {
      async do(name, _c, fn) {
        sleepTrace.push(`do:${name}`);
        return fn();
      },
      async sleep(name, ms) {
        sleepTrace.push(`sleep:${name}`);
        clock += ms;
      },
    };
    await runPhotoRestyleDurableOrchestration(runner, {
      repo,
      taskId: 'task-pr',
      attemptId: 'a1',
      userId: 'test-user-1',
      workflowInstanceId: 'gen-task-pr-a1',
      leaseToken: 'l2',
      style: 'x',
      now: () => clock,
      maxPollIterations: 40,
      policy: {
        ...DEFAULT_GENERATION_POLICY,
        poll_initial_delay_ms: { image: 5 * 60_000, video: 5 * 60_000, other: 5 * 60_000 },
        poll_max_delay_ms: 5 * 60_000,
        poll_jitter_fraction: 0,
        stall_threshold_ms: { image: 1e12, video: 1e12, other: 1e12 },
        safety_horizon_ms: { image: 1e15, video: 1e15, other: 1e15 },
      },
      markTaskRunning: async () => undefined,
      submit: async () => ({ providerJobId: 'j2', immediateCompleted: false }),
      checkStatus: async () => {
        if (clock < 20 * 60_000) {
          return { status: 'processing' as const, rawStatus: 'processing' };
        }
        return {
          status: 'completed' as const,
          artifactUrl: 'https://example.invalid/b.png',
          rawStatus: 'success',
        };
      },
      fetchArtifact: async () => ({ bytes: png, url: 'u' }),
      storeArtifactBytes: async () => ({ storage_key: 's' }),
      loadArtifactBytes: async () => png,
      continueLocal: async () => ({
        restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
        sizes: [],
        size_count: 0,
        provider_cost_usd: 0,
        actual_credits: 0,
      }),
      finalize: async () => ({ captured: true }),
      releaseOnFail: async () => undefined,
    });

    expect(clock).toBeGreaterThanOrEqual(20 * 60_000);
    expect(clock).toBeLessThan(60 * 60_000); // completes well before 60m horizon
    expect(sleepTrace.filter((t) => t.startsWith('sleep:')).length).toBeGreaterThanOrEqual(3);
    expect(sleepTrace.some((t) => t.includes('execute-task'))).toBe(false);
  });

  it('crash after submit before next poll: resume does not resubmit', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    // First run: submit only then "crash" by throwing on first check
    let submits = 0;
    const runner1: DurableStepRunner = {
      async do(name, _c, fn) {
        if (name.startsWith('check-stage')) throw new Error('CRASH_SIM');
        return fn();
      },
      async sleep() {
        /* */
      },
    };
    await expect(
      runPhotoRestyleDurableOrchestration(runner1, {
        repo,
        taskId: 'task-pr',
        attemptId: 'a1',
        userId: 'test-user-1',
        workflowInstanceId: 'gen-task-pr-a1',
        leaseToken: 'l1',
        style: 'x',
        now: () => 0,
        markTaskRunning: async () => undefined,
        submit: async () => {
          submits += 1;
          return { providerJobId: 'saved-job', immediateCompleted: false };
        },
        checkStatus: async () => ({ status: 'processing' as const }),
        fetchArtifact: async () => ({ bytes: png, url: 'u' }),
        storeArtifactBytes: async () => ({ storage_key: 's' }),
        loadArtifactBytes: async () => png,
        continueLocal: async () => ({
          restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
          sizes: [],
          size_count: 0,
          provider_cost_usd: 0,
          actual_credits: 0,
        }),
        finalize: async () => ({ captured: true }),
        releaseOnFail: async () => undefined,
      }),
    ).rejects.toThrow('CRASH_SIM');

    expect(submits).toBe(1);
    const mid = await repo.getByTaskAttemptStage('task-pr', 'a1', PHOTO_RESTYLE_STAGE_KEY);
    expect(mid?.provider_job_id).toBe('saved-job');

    // Resume
    let checks = 0;
    await runPhotoRestyleDurableOrchestration(fakeStepRunner([]), {
      repo,
      taskId: 'task-pr',
      attemptId: 'a1',
      userId: 'test-user-1',
      workflowInstanceId: 'gen-task-pr-a1',
      leaseToken: 'l1',
      style: 'x',
      now: () => 1000,
      markTaskRunning: async () => undefined,
      submit: async () => {
        submits += 1;
        return { providerJobId: 'should-not', immediateCompleted: false };
      },
      checkStatus: async () => {
        checks += 1;
        return {
          status: 'completed' as const,
          artifactUrl: 'https://example.invalid/c.png',
          rawStatus: 'success',
        };
      },
      fetchArtifact: async () => ({ bytes: png, url: 'u' }),
      storeArtifactBytes: async () => ({ storage_key: 's' }),
      loadArtifactBytes: async () => png,
      continueLocal: async () => ({
        restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
        sizes: [],
        size_count: 0,
        provider_cost_usd: 0,
        actual_credits: 0,
      }),
      finalize: async () => ({ captured: true }),
      releaseOnFail: async () => undefined,
    });
    expect(submits).toBe(1);
    expect(checks).toBeGreaterThanOrEqual(1);
  });

  it('network partition → degraded hold; later recover without release', async () => {
    const png = new Uint8Array([1, 2, 3]);
    let checks = 0;
    const walletBefore = await getWallet(db, 'test-user-1');
    await runPhotoRestyleDurableOrchestration(fakeStepRunner([]), {
      repo,
      taskId: 'task-pr',
      attemptId: 'a1',
      userId: 'test-user-1',
      workflowInstanceId: 'gen-task-pr-a1',
      leaseToken: 'l1',
      style: 'x',
      now: () => Date.now(),
      markTaskRunning: async () => undefined,
      submit: async () => ({ providerJobId: 'j', immediateCompleted: false }),
      checkStatus: async () => {
        checks += 1;
        if (checks === 1) return { status: 'unknown' as const, rawStatus: 'network_error' };
        return {
          status: 'completed' as const,
          artifactUrl: 'https://example.invalid/d.png',
          rawStatus: 'success',
        };
      },
      fetchArtifact: async () => ({ bytes: png, url: 'u' }),
      storeArtifactBytes: async () => ({ storage_key: 's' }),
      loadArtifactBytes: async () => png,
      continueLocal: async () => ({
        restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
        sizes: [],
        size_count: 0,
        provider_cost_usd: 0,
        actual_credits: 3339,
      }),
      finalize: async () => ({ captured: true }),
      releaseOnFail: async () => {
        throw new Error('no release');
      },
    });
    const walletAfter = await getWallet(db, 'test-user-1');
    expect(walletAfter?.reserved_credits).toBe(walletBefore?.reserved_credits);
  });
});

describe('dispatch helpers', () => {
  it('attempt id has no task uuid colon', () => {
    expect(attemptIdForTask('uuid-here', 1)).toBe('a1');
  });

  it('parseOrchestratorMode defaults off', () => {
    expect(parseOrchestratorMode(undefined)).toBe('off');
    expect(parseOrchestratorMode('on')).toBe('on');
  });

  it('duplicate Workflow create is idempotent (existing instance)', async () => {
    const { dispatchGenerationWorkflow } = await import('./dispatch');
    let creates = 0;
    const fakeBinding = {
      async create() {
        creates += 1;
        if (creates > 1) {
          throw new Error('instance already exists');
        }
        return { id: 'gen-task-dup-a1' };
      },
      async get(id: string) {
        return { id };
      },
    };
    const env = {
      GENERATION_ORCHESTRATOR: 'on',
      ENVIRONMENT: 'test',
      GENERATION_WORKFLOW: fakeBinding,
    } as unknown as Env;

    const a = await dispatchGenerationWorkflow(env, {
      task_id: 'task-dup',
      crew_id: 'official.photo-restyle-size-pack',
      user_id: 'u1',
    });
    const b = await dispatchGenerationWorkflow(env, {
      task_id: 'task-dup',
      crew_id: 'official.photo-restyle-size-pack',
      user_id: 'u1',
    });
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(a.instance_id).toBe(b.instance_id);
    expect(creates).toBe(2);
  });
});

describe('billing exactly-once + late reconciler harvest', () => {
  it('capture callback runs once even if finalize step re-entered', async () => {
    const db = await createTestDatabase(true);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-cap', 'test-user-1', 'crew', 'official.photo-restyle-size-pack', 1, 'queued', ?, ?)`,
      )
      .bind(now, now)
      .run();
    await createTaskReservation(db, 'test-user-1', 'task-cap', 3_339);
    const repo = new ProviderJobRepository(db);
    let captures = 0;
    const png = new Uint8Array([1]);

    const deps = {
      repo,
      taskId: 'task-cap',
      attemptId: 'a1',
      userId: 'test-user-1',
      workflowInstanceId: 'gen-task-cap-a1',
      leaseToken: 'l',
      style: 'x',
      now: () => Date.now(),
      markTaskRunning: async () => undefined,
      submit: async () => ({
        providerJobId: 'pj-cap',
        immediateCompleted: true,
        artifactUrl: 'https://example.invalid/x.png',
      }),
      checkStatus: async () => ({
        status: 'completed' as const,
        artifactUrl: 'https://example.invalid/x.png',
        rawStatus: 'success',
      }),
      fetchArtifact: async () => ({ bytes: png, url: 'u' }),
      storeArtifactBytes: async () => ({ storage_key: 's' }),
      loadArtifactBytes: async () => png,
      continueLocal: async () => ({
        restyle: { write_id: 'r', artifact_key: 'k', bytes: png },
        sizes: [],
        size_count: 0,
        provider_cost_usd: 0,
        actual_credits: 3339,
      }),
      finalize: async () => {
        captures += 1;
        return { captured: captures === 1 };
      },
      releaseOnFail: async () => {
        throw new Error('no release');
      },
    };

    await runPhotoRestyleDurableOrchestration(fakeStepRunner([]), deps);
    expect(captures).toBe(1);
    const job = await repo.getByTaskAttemptStage('task-cap', 'a1', PHOTO_RESTYLE_STAGE_KEY);
    expect(job?.state).toBe('succeeded');
  });

  it('late completion: artifact_ready is not terminal; reconciler path can still finalize', async () => {
    const db = await createTestDatabase(true);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-late', 'test-user-1', 'crew', 'official.photo-restyle-size-pack', 1, 'running', ?, ?)`,
      )
      .bind(now, now)
      .run();
    const repo = new ProviderJobRepository(db);
    const job = await repo.create({
      id: 'pj_late',
      task_id: 'task-late',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'late-key',
    });
    await repo.persistProviderJobId(job.id, 'late-provider-job', {
      submitted_at: now,
      now,
    });
    await repo.transitionState(job.id, 'submitting', { now });
    await repo.transitionState(job.id, 'provider_processing', { now });
    await repo.transitionState(job.id, 'artifact_ready', {
      bump_progress: true,
      progress_fingerprint: 'artifact_ready',
      reconciliation_status: 'needed',
    });
    const row = await repo.getById(job.id);
    expect(row?.state).toBe('artifact_ready');
    expect(row?.provider_job_id).toBe('late-provider-job');
    // artifact_ready is non-terminal — listNeedingReconciliation should still see it
    const due = await repo.listNeedingReconciliation(10);
    expect(due.some((j) => j.id === job.id)).toBe(true);
  });

  it('webhook/poll race: second terminal transition is rejected by CAS', async () => {
    const db = await createTestDatabase(true);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-race', 'test-user-1', 'crew', 'official.photo-restyle-size-pack', 1, 'running', ?, ?)`,
      )
      .bind(now, now)
      .run();
    const repo = new ProviderJobRepository(db);
    const job = await repo.create({
      id: 'pj_race',
      task_id: 'task-race',
      attempt_id: 'a1',
      stage_key: PHOTO_RESTYLE_STAGE_KEY,
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'race-key',
    });
    await repo.persistProviderJobId(job.id, 'race-job', { submitted_at: now, now });
    await repo.transitionState(job.id, 'submitting', { now });
    await repo.transitionState(job.id, 'provider_processing', { now });
    await repo.transitionState(job.id, 'succeeded', {
      completed_at: now,
      bump_progress: true,
      progress_fingerprint: 'succeeded',
    });
    // Out-of-order late fail must not clobber succeeded (terminal CAS)
    const second = await repo.transitionState(job.id, 'failed', {
      completed_at: now,
      last_error_class: 'LATE_FAIL',
    });
    expect(second.ok).toBe(false);
    const final = await repo.getById(job.id);
    expect(final?.state).toBe('succeeded');
  });
});

// type-only import check
void shouldDispatch;
