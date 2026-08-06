/**
 * Generation state machine — monotonic transitions; terminal irreversible.
 */

import {
  type GenerationState,
  isTerminalGenerationState,
} from './types';

/** Allowed forward edges. Self-transitions allowed for lease renew / progress bump. */
const ALLOWED: Record<GenerationState, readonly GenerationState[]> = {
  queued: ['queued', 'submitting', 'provider_processing', 'needs_reconciliation', 'cancelled', 'failed'],
  submitting: [
    'submitting',
    'provider_processing',
    'artifact_ready',
    'degraded',
    'failed',
    'cancelled',
    'needs_reconciliation',
  ],
  provider_processing: [
    'provider_processing',
    'artifact_ready',
    'validating',
    'succeeded',
    'stalled',
    'degraded',
    'failed',
    'cancelled',
    'needs_reconciliation',
  ],
  artifact_ready: [
    'artifact_ready',
    'validating',
    'succeeded',
    'failed',
    'needs_reconciliation',
  ],
  validating: ['validating', 'succeeded', 'failed', 'needs_reconciliation'],
  degraded: [
    'degraded',
    'provider_processing',
    'stalled',
    'artifact_ready',
    'failed',
    'cancelled',
    'needs_reconciliation',
  ],
  stalled: [
    'stalled',
    'provider_processing',
    'artifact_ready',
    'degraded',
    'needs_reconciliation',
    'failed',
    'cancelled',
  ],
  needs_reconciliation: [
    'needs_reconciliation',
    'provider_processing',
    'artifact_ready',
    'stalled',
    'degraded',
    'succeeded',
    'failed',
    'cancelled',
  ],
  succeeded: ['succeeded'],
  failed: ['failed'],
  cancelled: ['cancelled'],
};

export function canTransition(from: GenerationState, to: GenerationState): boolean {
  if (from === to) return true;
  if (isTerminalGenerationState(from) && from !== to) return false;
  return (ALLOWED[from] ?? []).includes(to);
}

export function assertTransition(from: GenerationState, to: GenerationState): void {
  if (!canTransition(from, to)) {
    throw new Error(`INVALID_GENERATION_TRANSITION:${from}->${to}`);
  }
}

/**
 * Rank for out-of-order ignore: higher = later. Equal rank keeps current unless fingerprint newer.
 * Webhook/poll race: ignore updates that would move backwards in rank (except recovery edges).
 */
const STATE_RANK: Record<GenerationState, number> = {
  queued: 0,
  submitting: 1,
  provider_processing: 2,
  degraded: 2,
  stalled: 2,
  needs_reconciliation: 2,
  artifact_ready: 3,
  validating: 4,
  succeeded: 5,
  failed: 5,
  cancelled: 5,
};

export function shouldIgnoreOutOfOrder(
  current: GenerationState,
  incoming: GenerationState,
): boolean {
  if (isTerminalGenerationState(current) && current !== incoming) return true;
  // Allow recovery from hold states into processing/artifact
  if (
    (current === 'stalled' || current === 'degraded' || current === 'needs_reconciliation') &&
    (incoming === 'provider_processing' ||
      incoming === 'artifact_ready' ||
      incoming === 'succeeded')
  ) {
    return false;
  }
  return STATE_RANK[incoming] < STATE_RANK[current];
}
