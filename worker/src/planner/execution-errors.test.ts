import { describe, expect, it } from 'vitest';
import {
  classifyExecutionError,
  decideRecovery,
  DEFAULT_RETRY_BUDGET,
} from './execution-errors';

describe('execution errors + recovery policy', () => {
  it('classifies validation / capability / provider / credits', () => {
    expect(classifyExecutionError({ error_code: 'VALIDATION_ERROR' }).class).toBe('validation');
    expect(classifyExecutionError({ error_code: 'WORKER_NOT_READY' }).class).toBe('capability');
    expect(classifyExecutionError({ error_code: 'PROVIDER_EXECUTE_FAILED', http_status: 503 }).class).toBe(
      'provider',
    );
    expect(classifyExecutionError({ error_code: 'INSUFFICIENT_CREDITS' }).class).toBe('credits');
  });

  it('allows retry within budget for retryable errors', () => {
    const error = classifyExecutionError({ failure_class: 'retryable' });
    const decision = decideRecovery(error, { retry_budget_remaining: DEFAULT_RETRY_BUDGET });
    expect(decision.action.type).toBe('retry_same');
    expect(decision.silent_paid_recovery).toBe(false);
    expect(decision.retry_budget_remaining).toBe(DEFAULT_RETRY_BUDGET - 1);
  });

  it('never silent-pays for provider/capability recovery', () => {
    for (const input of [
      { error_code: 'PROVIDER_EXECUTE_FAILED' },
      { error_code: 'CAPABILITY_GAP' },
      { error_code: 'INSUFFICIENT_CREDITS' },
    ]) {
      const decision = decideRecovery(classifyExecutionError(input), { retry_budget_remaining: 0 });
      expect(decision.silent_paid_recovery).toBe(false);
      expect(decision.action.type).toBe('ask_user');
      if (decision.action.type === 'ask_user') {
        expect(decision.action.needs_new_quote).toBe(true);
      }
      expect(decision.error.release_credits).toBe(true);
      expect(decision.error.preserve_artifacts).toBe(true);
    }
  });

  it('aborts validation without inventing a paid retry', () => {
    const decision = decideRecovery(
      classifyExecutionError({ error_code: 'HANDOFF_INVALID', error_message: 'orphan read' }),
    );
    expect(decision.action.type).toBe('abort');
    expect(decision.silent_paid_recovery).toBe(false);
  });
});
