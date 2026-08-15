import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearCachedCrewRun,
  crewPlanKey,
  crewPlanWorkersFromResult,
  getCachedCrewRun,
  isOrphanRunningCrewRun,
  isPdfMime,
  isTerminalTaskStatus,
  isTextPreviewMime,
  mapTaskStepStatus,
  sequenceModeFromCrewRun,
  setCachedCrewRun,
  shouldResetCrewRunOnPlanChange,
  shouldResumeTaskPoll,
  withOptimisticFirstRunning,
} from './crewRunHelpers';
import type { PlannerResult, Task } from '../../lib/api';

const plan: Extract<PlannerResult, { kind: 'crew_plan' }> = {
  kind: 'crew_plan',
  crew_id: 'crew_test',
  title: 'Promo',
  summary: 'PDF promo',
  build_crew_cta: false,
  steps: [
    {
      worker_ref: 'ref-writer',
      role_label: 'Writer',
      prompt: 'Draft markdown',
    },
    {
      worker_ref: 'ref-assembler',
      role_label: 'Assembler',
      prompt: 'Build PDF',
    },
  ],
};

describe('crewRunHelpers', () => {
  beforeEach(() => {
    clearCachedCrewRun('msg-1');
  });

  it('maps task step statuses for chat worker rows', () => {
    expect(mapTaskStepStatus('pending')).toBe('waiting');
    expect(mapTaskStepStatus('running')).toBe('running');
    expect(mapTaskStepStatus('succeeded')).toBe('done');
    expect(mapTaskStepStatus('skipped')).toBe('done');
    expect(mapTaskStepStatus('failed')).toBe('failed');
  });

  it('treats succeeded/failed/cancelled as terminal', () => {
    expect(isTerminalTaskStatus('queued')).toBe(false);
    expect(isTerminalTaskStatus('running')).toBe(false);
    expect(isTerminalTaskStatus('succeeded')).toBe(true);
    expect(isTerminalTaskStatus('failed')).toBe(true);
    expect(isTerminalTaskStatus('cancelled')).toBe(true);
  });

  it('overlays live task steps onto plan workers', () => {
    const task: Pick<Task, 'steps'> = {
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_id: 'writer.mid.gemini-3.5-flash-lite',
          status: 'succeeded',
        },
        {
          id: 's2',
          step_order: 2,
          worker_id: 'document_assembler.utility.local',
          status: 'running',
        },
      ],
    };

    const workers = crewPlanWorkersFromResult(plan, task);
    expect(workers).toHaveLength(2);
    expect(workers[0]?.status).toBe('done');
    expect(workers[1]?.status).toBe('running');
    expect(workers[0]?.name).toBe('Writer');
  });

  it('dedupes identical name/role and never surfaces internal WorkerInstruction', () => {
    const leaked: Extract<PlannerResult, { kind: 'crew_plan' }> = {
      kind: 'crew_plan',
      crew_id: 'crew_i2i',
      title: '雪景',
      summary: 'I2I',
      build_crew_cta: false,
      steps: [
        {
          worker_ref: 'wkr_editor',
          role_label: '中級設計師',
          prompt: [
            'STEP 1 — role: 中級設計師',
            'CONSTRAINTS:',
            '- secret',
            'ACCEPTANCE:',
            '- ok',
            '<USER_DATA>',
            'topic: snow',
            '</USER_DATA>',
            'Planner refinement: nested',
          ].join('\n'),
        },
      ],
    };
    const workers = crewPlanWorkersFromResult(leaked);
    expect(workers[0]?.name).toBe('中級設計師');
    expect(workers[0]?.role).toBe('');
    expect(workers[0]?.description).not.toMatch(
      /CONSTRAINTS|USER_DATA|ACCEPTANCE|Planner refinement|STEP 1/i,
    );
    expect(workers[0]?.description.length).toBeGreaterThan(0);
  });

  it('prefers display_summary over raw prompt for consumer rows', () => {
    const withSummary: Extract<PlannerResult, { kind: 'crew_plan' }> = {
      ...plan,
      steps: [
        {
          worker_ref: 'ref-writer',
          role_label: 'Writer',
          display_summary: '撰寫推廣文案（文字）',
          prompt: 'STEP 1\nCONSTRAINTS:\n<USER_DATA>x</USER_DATA>',
        },
      ],
    };
    const workers = crewPlanWorkersFromResult(withSummary);
    expect(workers[0]?.description).toBe('撰寫推廣文案（文字）');
  });

  it('defaults to waiting when no task yet', () => {
    const workers = crewPlanWorkersFromResult(plan);
    expect(workers.every((w) => w.status === 'waiting')).toBe(true);
  });

  it('does not reset UI on remount for the same plan key', () => {
    expect(shouldResetCrewRunOnPlanChange(null, 'crew_test:2', undefined)).toBe(false);
    expect(
      shouldResetCrewRunOnPlanChange('crew_test:2', 'crew_test:2', {
        taskId: 't1',
        artifactId: 'a1',
        status: 'succeeded',
      }),
    ).toBe(false);
  });

  it('resets only when crew plan identity changes', () => {
    expect(
      shouldResetCrewRunOnPlanChange('crew_test:2', 'crew_other:2', {
        taskId: 't1',
        artifactId: 'a1',
        status: 'succeeded',
      }),
    ).toBe(true);
  });

  it('maps persisted run to sequence mode without inventing fake done', () => {
    expect(sequenceModeFromCrewRun(undefined)).toBe('plan');
    expect(sequenceModeFromCrewRun({ taskId: null, artifactId: null, status: 'idle' })).toBe(
      'plan',
    );
    expect(
      sequenceModeFromCrewRun({ taskId: 't1', artifactId: null, status: 'running' }),
    ).toBe('running');
    expect(
      sequenceModeFromCrewRun({ taskId: 't1', artifactId: 'a1', status: 'succeeded' }),
    ).toBe('done');
    expect(
      sequenceModeFromCrewRun({ taskId: 't1', artifactId: null, status: 'failed' }),
    ).toBe('done');
  });

  it('caches crew run by message id for remount restore', () => {
    setCachedCrewRun('msg-1', {
      taskId: 't1',
      artifactId: 'a1',
      status: 'succeeded',
    });
    expect(getCachedCrewRun('msg-1')?.artifactId).toBe('a1');
    clearCachedCrewRun('msg-1');
    expect(getCachedCrewRun('msg-1')).toBeUndefined();
  });

  it('detects preview / pdf mimes', () => {
    expect(isTextPreviewMime('text/markdown; charset=utf-8')).toBe(true);
    expect(isTextPreviewMime('application/pdf')).toBe(false);
    expect(isPdfMime('application/pdf')).toBe(true);
    expect(crewPlanKey(plan)).toBe('crew_test:2');
  });

  it('marks step 1 running optimistically so UI never flashes Preparing', () => {
    const rows = withOptimisticFirstRunning(crewPlanWorkersFromResult(plan));
    expect(rows[0]?.status).toBe('running');
    expect(rows[1]?.status).toBe('waiting');
  });

  it('exposes poll ceiling aligned with media task wall budget', async () => {
    const { CHAT_TASK_POLL_MAX_MS, CHAT_TASK_POLL_MS, CHAT_TASK_POLL_NETWORK_RETRIES } =
      await import('./crewRunHelpers');
    expect(CHAT_TASK_POLL_MS).toBe(1500);
    // Must cover MEDIA_STEP (10m) + TASK_WALL (12m) with buffer — not 5m.
    expect(CHAT_TASK_POLL_MAX_MS).toBeGreaterThanOrEqual(12 * 60 * 1000);
    expect(CHAT_TASK_POLL_NETWORK_RETRIES).toBe(3);
  });

  it('maps authoritative succeeded task into terminal crew-run for rehydrate', async () => {
    const { crewRunFromAuthoritativeTask } = await import('./crewRunHelpers');
    const run = crewRunFromAuthoritativeTask({
      id: 'task-1',
      status: 'succeeded',
      steps: [{ id: 's1', step_order: 1, worker_id: 'w', status: 'succeeded' }],
      output_artifact_ids: ['art-1'],
    } as Task);
    expect(run.status).toBe('succeeded');
    expect(run.taskId).toBe('task-1');
    expect(run.artifactId).toBe('art-1');
  });

  it('dedupes crew-run kickoff across remounts', async () => {
    const { clearCrewRunKickoff, hasCrewRunKickoff, markCrewRunKickoff } = await import(
      './crewRunHelpers'
    );
    clearCrewRunKickoff('msg-kick');
    expect(markCrewRunKickoff('msg-kick')).toBe(true);
    expect(markCrewRunKickoff('msg-kick')).toBe(false);
    expect(hasCrewRunKickoff('msg-kick')).toBe(true);
    clearCrewRunKickoff('msg-kick');
    expect(hasCrewRunKickoff('msg-kick')).toBe(false);
  });

  it('detects orphan running (no taskId) vs resumable poll', () => {
    expect(
      isOrphanRunningCrewRun({ taskId: null, artifactId: null, status: 'running' }),
    ).toBe(true);
    expect(
      shouldResumeTaskPoll({ taskId: null, artifactId: null, status: 'running' }),
    ).toBe(false);
    expect(
      isOrphanRunningCrewRun({ taskId: 't1', artifactId: null, status: 'running' }),
    ).toBe(false);
    expect(
      shouldResumeTaskPoll({ taskId: 't1', artifactId: null, status: 'running' }),
    ).toBe(true);
    expect(
      shouldResumeTaskPoll({ taskId: 't1', artifactId: null, status: 'succeeded' }),
    ).toBe(false);
  });
});
