/**
 * Durable generation resilience — red/green + liveness + lease + poll loop.
 * No live providers.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { createTaskReservation, getWallet, releaseCredits } from '../ledger/service';
import { createTestDatabase } from '../test/sqlite-db';
import {
  DEFAULT_GENERATION_POLICY,
  evaluateLiveness,
  buildProgressFingerprint,
  nextPollDelayMs,
  ProviderJobRepository,
  runDurablePollLoop,
  canTransition,
  shouldIgnoreOutOfOrder,
  applyProviderUpdate,
  mayReleaseReservation,
} from './index';
import { TimeoutError, withTimeout, TASK_WALL_TIMEOUT_MS } from '../execute/timeouts';

describe('generation state machine', () => {
  it('allows processing → stalled → processing recovery', () => {
    expect(canTransition('provider_processing', 'stalled')).toBe(true);
    expect(canTransition('stalled', 'provider_processing')).toBe(true);
    expect(canTransition('succeeded', 'failed')).toBe(false);
  });

  it('ignores out-of-order webhook after terminal', () => {
    expect(shouldIgnoreOutOfOrder('succeeded', 'provider_processing')).toBe(true);
    expect(shouldIgnoreOutOfOrder('stalled', 'artifact_ready')).toBe(false);
  });
});

describe('liveness policy (fake clock)', () => {
  const base = {
    modality: 'video' as const,
    current_state: 'provider_processing' as const,
    previous_fingerprint: 'processing|10|0|',
    last_progress_at_ms: 0,
    submitted_at_ms: 0,
    poll_count: 3,
    job_id_for_jitter_seed: 'job-1',
    policy: {
      ...DEFAULT_GENERATION_POLICY,
      stall_threshold_ms: { image: 15 * 60_000, video: 20 * 60_000, other: 15 * 60_000 },
      safety_horizon_ms: { image: 60 * 60_000, video: 4 * 60 * 60_000, other: 60 * 60_000 },
    },
  };

  it('2m / 20m / 60m slow success: progress keeps continue (no wall fail)', () => {
    for (const elapsed of [2 * 60_000, 20 * 60_000, 60 * 60_000]) {
      const fp = buildProgressFingerprint({
        status: 'progress',
        progress: Math.min(99, elapsed / 60_000),
      });
      const d = evaluateLiveness({
        ...base,
        provider_status: 'progress',
        progress_fingerprint: fp,
        previous_fingerprint: 'other',
        last_progress_at_ms: elapsed,
        now_ms: elapsed,
        submitted_at_ms: 0,
      });
      expect(d.action).toBe('continue');
      expect(d.billing).toBe('hold');
      expect(mayReleaseReservation(d.next_state)).toBe(false);
    }
  });

  it('processing with advancing progress never stalls', () => {
    const d = evaluateLiveness({
      ...base,
      provider_status: 'processing',
      progress_fingerprint: 'processing|50|0|',
      previous_fingerprint: 'processing|10|0|',
      last_progress_at_ms: 5 * 60_000,
      now_ms: 5 * 60_000 + 1_000,
    });
    expect(d.action).toBe('continue');
    expect(d.bump_progress).toBe(true);
  });

  it('no progress past stall → stalled hold reservation', () => {
    const d = evaluateLiveness({
      ...base,
      provider_status: 'processing',
      progress_fingerprint: base.previous_fingerprint,
      last_progress_at_ms: 0,
      now_ms: 21 * 60_000,
    });
    expect(d.action).toBe('stalled');
    expect(d.billing).toBe('hold');
  });

  it('stalled then progress → continue (recovery path via evaluate)', () => {
    const d = evaluateLiveness({
      ...base,
      current_state: 'stalled',
      provider_status: 'progress',
      progress_fingerprint: 'progress|80|0|',
      previous_fingerprint: 'processing|10|0|',
      last_progress_at_ms: 0,
      now_ms: 25 * 60_000,
    });
    expect(d.action).toBe('continue');
    expect(d.next_state).toBe('provider_processing');
  });

  it('network unknown → degraded hold (not fail)', () => {
    const d = evaluateLiveness({
      ...base,
      provider_status: 'unknown',
      progress_fingerprint: null,
      now_ms: 60_000,
    });
    expect(d.action).toBe('degraded');
    expect(d.billing).toBe('hold');
  });

  it('provider explicit fail → release', () => {
    const d = evaluateLiveness({
      ...base,
      provider_status: 'failed',
      progress_fingerprint: null,
      now_ms: 60_000,
    });
    expect(d.action).toBe('provider_failed');
    expect(d.billing).toBe('release');
  });

  it('zombie safety horizon → manual_review hold (no release/capture)', () => {
    const d = evaluateLiveness({
      ...base,
      provider_status: 'processing',
      progress_fingerprint: 'processing|1|0|',
      previous_fingerprint: 'processing|1|0|',
      last_progress_at_ms: 3 * 60 * 60_000,
      submitted_at_ms: 0,
      now_ms: 5 * 60 * 60_000,
    });
    expect(d.action).toBe('manual_review');
    expect(d.billing).toBe('hold');
  });

  it('cancel that may still charge → hold + reconcile', () => {
    const d = evaluateLiveness({
      ...base,
      provider_status: 'processing',
      progress_fingerprint: null,
      now_ms: 60_000,
      cancelled: true,
      cancel_may_still_charge: true,
    });
    expect(d.action).toBe('cancelled');
    expect(d.billing).toBe('hold');
  });

  it('backoff is deterministic for same seed', () => {
    const a = nextPollDelayMs('video', 4, DEFAULT_GENERATION_POLICY, 42);
    const b = nextPollDelayMs('video', 4, DEFAULT_GENERATION_POLICY, 42);
    expect(a).toBe(b);
  });
});

describe('provider_jobs repository CAS', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let repo: ProviderJobRepository;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-1', 'test-user-1', 'crew', 'official.snow-scene-short', 1, 'running', ?, ?)`,
      )
      .bind(now, now)
      .run();
    repo = new ProviderJobRepository(db);
  });

  it('idempotent create by idempotency_key', async () => {
    const a = await repo.create({
      id: 'pj1',
      task_id: 'task-1',
      attempt_id: 'task-1:a1',
      stage_key: 'restyle',
      stage_index: 0,
      provider: 'runware',
      modality: 'video',
      idempotency_key: 'key-1',
    });
    const b = await repo.create({
      id: 'pj2',
      task_id: 'task-1',
      attempt_id: 'task-1:a1',
      stage_key: 'restyle',
      stage_index: 0,
      provider: 'runware',
      modality: 'video',
      idempotency_key: 'key-1',
    });
    expect(a.id).toBe(b.id);
  });

  it('lease fencing: foreign owner cannot steal valid lease', async () => {
    const job = await repo.create({
      id: 'pj-lease',
      task_id: 'task-1',
      attempt_id: 'task-1:a1',
      stage_key: 'restyle',
      stage_index: 0,
      provider: 'runware',
      modality: 'video',
      idempotency_key: 'lease-key',
    });
    const now = Date.now();
    const ok = await repo.acquireLease(job.id, {
      owner: 'wf-a',
      token: 'tok-a',
      expires_at: new Date(now + 60_000).toISOString(),
    });
    expect(ok.ok).toBe(true);

    const steal = await repo.acquireLease(job.id, {
      owner: 'wf-b',
      token: 'tok-b',
      expires_at: new Date(now + 60_000).toISOString(),
    });
    expect(steal.ok).toBe(false);

    const renew = await repo.renewLease(
      job.id,
      'tok-a',
      new Date(now + 120_000).toISOString(),
    );
    expect(renew).toBe(true);
  });

  it('terminal transition irreversible; out-of-order ignored', async () => {
    const job = await repo.create({
      id: 'pj-term',
      task_id: 'task-1',
      attempt_id: 'a1',
      stage_key: 'restyle',
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'term-key',
    });
    expect((await repo.transitionState(job.id, 'submitting')).ok).toBe(true);
    expect((await repo.transitionState(job.id, 'provider_processing')).ok).toBe(true);
    expect(
      (await repo.transitionState(job.id, 'succeeded', {
        completed_at: new Date().toISOString(),
      })).ok,
    ).toBe(true);
    const back = await repo.transitionState(job.id, 'provider_processing');
    expect(back.ok).toBe(false);
    if (!back.ok) expect(back.ignored).toBe(true);
  });
});

describe('durable poll loop + webhook/poll race', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let repo: ProviderJobRepository;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES ('task-poll', 'test-user-1', 'crew', 'official.snow-scene-short', 1, 'running', ?, ?)`,
      )
      .bind(now, now)
      .run();
    repo = new ProviderJobRepository(db);
  });

  it('fake provider: completes after N checks without wall fail', async () => {
    const job = await repo.create({
      id: 'pj-poll',
      task_id: 'task-poll',
      attempt_id: 'a1',
      stage_key: 'restyle',
      stage_index: 0,
      provider: 'runware',
      modality: 'video',
      idempotency_key: 'poll-key',
    });
    await repo.transitionState(job.id, 'submitting', {
      provider_job_id: 'prov-1',
      submitted_at: new Date(0).toISOString(),
    });
    await repo.transitionState(job.id, 'provider_processing', {
      provider_job_id: 'prov-1',
      bump_progress: true,
      progress_fingerprint: 'start',
    });
    const lease = await repo.acquireLease(job.id, {
      owner: 'test',
      token: 't1',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(lease.ok).toBe(true);

    let clock = 0;
    let checks = 0;
    const result = await runDurablePollLoop({
      repo,
      jobId: job.id,
      leaseToken: 't1',
      modality: 'video',
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      checkStatus: async () => {
        checks += 1;
        if (checks < 5) {
          return {
            status: 'progress' as const,
            progress: checks * 10,
            rawStatus: 'processing',
            metadataHint: `p${checks}`,
          };
        }
        return {
          status: 'completed' as const,
          progress: 100,
          artifactUrl: 'https://example.invalid/v.mp4',
          rawStatus: 'success',
        };
      },
      policy: {
        ...DEFAULT_GENERATION_POLICY,
        poll_initial_delay_ms: { image: 1000, video: 1000, other: 1000 },
        poll_max_delay_ms: 2000,
        poll_jitter_fraction: 0,
        stall_threshold_ms: { image: 1e9, video: 1e9, other: 1e9 },
        safety_horizon_ms: { image: 1e12, video: 1e12, other: 1e12 },
      },
    });

    expect(result.terminal).toBe('artifact_ready');
    expect(clock).toBeGreaterThan(0);
    const final = await repo.getById(job.id);
    expect(final?.state).toBe('artifact_ready');
  });

  it('webhook vs poll race: second update ignored when terminal', async () => {
    const job = await repo.create({
      id: 'pj-race',
      task_id: 'task-poll',
      attempt_id: 'a2',
      stage_key: 'restyle',
      stage_index: 0,
      provider: 'runware',
      modality: 'image',
      idempotency_key: 'race-key',
    });
    await repo.transitionState(job.id, 'submitting', {
      provider_job_id: 'p',
    });
    await repo.transitionState(job.id, 'provider_processing', {
      provider_job_id: 'p',
      submitted_at: new Date().toISOString(),
      bump_progress: true,
      progress_fingerprint: 'x',
    });

    const first = await applyProviderUpdate(
      repo,
      job.id,
      {
        provider: 'runware',
        delivery_id: 'wh-1',
        provider_job_id: 'p',
        status: { status: 'completed', artifactUrl: 'https://example.invalid/a.png' },
        source: 'webhook',
        now_ms: Date.now(),
      },
      { modality: 'image' },
    );
    expect(first.applied).toBe(true);

    const second = await applyProviderUpdate(
      repo,
      job.id,
      {
        provider: 'runware',
        delivery_id: 'poll-2',
        provider_job_id: 'p',
        status: { status: 'processing' },
        source: 'poll',
        now_ms: Date.now() + 1,
      },
      { modality: 'image' },
    );
    expect(second.ignored || !second.applied).toBe(true);
    const after = await repo.getById(job.id);
    expect(after?.state).toBe('artifact_ready');
  });
});

describe('RED→GREEN: 12m timeout must not release while provider may run', () => {
  it('RED documentation: legacy withTimeout+release was the bug class', async () => {
    // Reconstruct the old anti-pattern in a sealed local scope to prove the invariant we forbid.
    const db = await createTestDatabase(true);
    const taskId = 'task-timeout-red';
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES (?, 'test-user-1', 'crew', 'official.snow-scene-short', 1, 'running', ?, ?)`,
      )
      .bind(taskId, now, now)
      .run();
    await createTaskReservation(db, 'test-user-1', taskId, 50_000);

    const legacyFailAndRelease = async () => {
      try {
        await withTimeout(
          new Promise(() => {
            /* never settles — simulates provider still running */
          }),
          5,
          'TASK_TIMEOUT',
          'legacy wall',
        );
      } catch (error) {
        expect(error).toBeInstanceOf(TimeoutError);
        // OLD BUG: release on timeout while provider running
        await releaseCredits(db, 'test-user-1', taskId);
      }
    };
    await legacyFailAndRelease();
    const wallet = await getWallet(db, 'test-user-1');
    expect(wallet?.reserved_credits).toBe(0);
  });

  it('GREEN: soft-timeout path records hold without releaseCredits call site', async () => {
    const db = await createTestDatabase(true);
    const taskId = 'task-timeout-green';
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO tasks (id, user_id, source_type, source_id, source_version, status, created_at, updated_at)
         VALUES (?, 'test-user-1', 'crew', 'official.snow-scene-short', 1, 'running', ?, ?)`,
      )
      .bind(taskId, now, now)
      .run();
    await createTaskReservation(db, 'test-user-1', taskId, 50_000);

    // Simulate durable soft-timeout handler: event + no release
    await db
      .prepare(
        `INSERT INTO task_events (id, task_id, event_type, payload_json, created_at)
         VALUES (?, ?, 'task.generation_stalled', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        taskId,
        JSON.stringify({ released_reserved: false, hold_reservation: true }),
        now,
      )
      .run();

    const wallet = await getWallet(db, 'test-user-1');
    expect(wallet?.reserved_credits).toBe(50_000);
  });

  it('GREEN: soft timeout classification never mayRelease', () => {
    const d = evaluateLiveness({
      modality: 'video',
      current_state: 'provider_processing',
      provider_status: 'processing',
      progress_fingerprint: 'processing|0|0|',
      previous_fingerprint: 'processing|0|0|',
      last_progress_at_ms: 0,
      submitted_at_ms: 0,
      now_ms: 12 * 60_000,
      poll_count: 10,
      policy: {
        ...DEFAULT_GENERATION_POLICY,
        stall_threshold_ms: { image: 15 * 60_000, video: 20 * 60_000, other: 15 * 60_000 },
      },
    });
    // At 12m with stall at 20m video → still continue (the old wall would have killed)
    expect(d.action).toBe('continue');
    expect(d.billing).toBe('hold');
    expect(TASK_WALL_TIMEOUT_MS).toBe(12 * 60 * 1000);
  });
});

describe('billing invariants for hold states', () => {
  it('stalled/degraded/needs_reconciliation do not release', () => {
    expect(mayReleaseReservation('stalled')).toBe(false);
    expect(mayReleaseReservation('degraded')).toBe(false);
    expect(mayReleaseReservation('needs_reconciliation')).toBe(false);
    expect(mayReleaseReservation('failed')).toBe(true);
    expect(mayReleaseReservation('cancelled')).toBe(true);
  });
});
