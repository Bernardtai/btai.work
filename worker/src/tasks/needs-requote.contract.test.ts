import { describe, expect, it } from 'vitest';
import {
  buildFailureEnvelope,
  resolveTypedFailureKind,
} from './failure-envelope';
import { classifyProviderFailure } from '../providers/failure-classify';
import { NEEDS_REQUOTE_CODE, WORKER_GEO_UNAVAILABLE_CODE } from '../geo';

describe('P0-D · NEEDS_REQUOTE typed semantics', () => {
  it('preserves dispatch details.failure_kind=NEEDS_REQUOTE over message reclassify', () => {
    const typed = resolveTypedFailureKind({
      errorCode: WORKER_GEO_UNAVAILABLE_CODE,
      errorMessage: 'Provider blocked this role in your region.',
      details: { failure_kind: NEEDS_REQUOTE_CODE },
      classify: classifyProviderFailure,
    });
    expect(typed.failure_kind).toBe('NEEDS_REQUOTE');
    expect(typed.needs_requote).toBe(true);
  });

  it('maps WORKER_GEO_UNAVAILABLE to NEEDS_REQUOTE when details omitted', () => {
    const typed = resolveTypedFailureKind({
      errorCode: WORKER_GEO_UNAVAILABLE_CODE,
      errorMessage: 'geo deny',
      details: null,
      classify: classifyProviderFailure,
    });
    expect(typed.failure_kind).toBe('NEEDS_REQUOTE');
    expect(typed.needs_requote).toBe(true);
  });

  it('builds envelope with needs_requote + ask_user recovery contract', () => {
    const envelope = buildFailureEnvelope({
      class: 'provider',
      error_code: WORKER_GEO_UNAVAILABLE_CODE,
      failed_step_order: 2,
      failed_worker_ref: 'wkr_abc',
      checkpoints: [],
      failure_kind: 'NEEDS_REQUOTE',
      needs_requote: true,
      recovery: {
        action: 'ask_user',
        needs_new_quote: true,
        offer: 'requote',
        retry_budget_remaining: 0,
        silent_paid_recovery: false,
      },
    });
    expect(envelope.failure_kind).toBe('NEEDS_REQUOTE');
    expect(envelope.needs_requote).toBe(true);
    expect(envelope.recovery?.needs_new_quote).toBe(true);
    expect(envelope.recovery?.silent_paid_recovery).toBe(false);
  });
});
