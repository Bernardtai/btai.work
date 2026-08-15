import { describe, expect, it, vi } from 'vitest';
import {
  DOCUMENT_ASSEMBLE_TIMEOUT_MS,
  LLM_PROVIDER_TIMEOUT_MS,
  LLM_STEP_TIMEOUT_MS,
  LOCAL_TOOL_TIMEOUT_MS,
  MEDIA_STEP_TIMEOUT_MS,
  TASK_WALL_TIMEOUT_MS,
  TimeoutError,
  assertWithinWallBudget,
  withTimeout,
} from './timeouts';
import { RUNWARE_IMAGE_POLL } from '../providers/runware';

describe('execute timeouts', () => {
  it('exports P0 budgets', () => {
    expect(TASK_WALL_TIMEOUT_MS).toBe(12 * 60 * 1000);
    expect(LLM_STEP_TIMEOUT_MS).toBe(90 * 1000);
    expect(LLM_PROVIDER_TIMEOUT_MS).toBe(60 * 1000);
    expect(LLM_PROVIDER_TIMEOUT_MS).toBeLessThan(LLM_STEP_TIMEOUT_MS);
    expect(LOCAL_TOOL_TIMEOUT_MS).toBe(30 * 1000);
    expect(DOCUMENT_ASSEMBLE_TIMEOUT_MS).toBe(180 * 1000);
    expect(DOCUMENT_ASSEMBLE_TIMEOUT_MS).toBeGreaterThan(LOCAL_TOOL_TIMEOUT_MS);
    expect(TASK_WALL_TIMEOUT_MS).toBeGreaterThan(DOCUMENT_ASSEMBLE_TIMEOUT_MS);
    expect(MEDIA_STEP_TIMEOUT_MS).toBe(
      RUNWARE_IMAGE_POLL.intervalMs * RUNWARE_IMAGE_POLL.maxAttempts,
    );
    expect(MEDIA_STEP_TIMEOUT_MS).toBeGreaterThan(LLM_STEP_TIMEOUT_MS);
    expect(TASK_WALL_TIMEOUT_MS).toBeGreaterThanOrEqual(MEDIA_STEP_TIMEOUT_MS);
  });

  it('withTimeout resolves when work finishes first', async () => {
    const value = await withTimeout(Promise.resolve(42), 1000, 'STEP_TIMEOUT', 'slow');
    expect(value).toBe(42);
  });

  it('withTimeout rejects TimeoutError when budget elapses', async () => {
    await expect(
      withTimeout(
        new Promise((resolve) => {
          setTimeout(() => resolve('late'), 200);
        }),
        20,
        'TOOL_TIMEOUT',
        'tool too slow',
      ),
    ).rejects.toMatchObject({
      name: 'TimeoutError',
      code: 'TOOL_TIMEOUT',
      message: 'tool too slow',
    });
  });

  it('assertWithinWallBudget throws TASK_TIMEOUT past budget', () => {
    expect(() => assertWithinWallBudget(Date.now() - 10, 5)).toThrow(TimeoutError);
    expect(() => assertWithinWallBudget(Date.now(), 60_000)).not.toThrow();
  });

  it('TimeoutError carries code for HITL / task.failed', () => {
    const err = new TimeoutError('TASK_TIMEOUT', 'wall exceeded');
    expect(err.code).toBe('TASK_TIMEOUT');
    expect(err).toBeInstanceOf(Error);
  });
});

describe('execute timeouts · fake timers', () => {
  it('fires at the configured ms', async () => {
    vi.useFakeTimers();
    try {
      const pending = withTimeout(
        new Promise(() => {
          /* never */
        }),
        90_000,
        'STEP_TIMEOUT',
        'llm slow',
      );
      const assertion = expect(pending).rejects.toMatchObject({ code: 'STEP_TIMEOUT' });
      await vi.advanceTimersByTimeAsync(90_000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});
