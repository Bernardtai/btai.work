/**
 * Durable generation state model (provider_jobs SSOT).
 * Terminal states are irreversible; degraded/stalled/needs_reconciliation are not terminal.
 */

export const GENERATION_STATES = [
  'queued',
  'submitting',
  'provider_processing',
  'artifact_ready',
  'validating',
  'succeeded',
  'degraded',
  'stalled',
  'needs_reconciliation',
  'failed',
  'cancelled',
] as const;

export type GenerationState = (typeof GENERATION_STATES)[number];

export const TERMINAL_GENERATION_STATES = ['succeeded', 'failed', 'cancelled'] as const;
export type TerminalGenerationState = (typeof TERMINAL_GENERATION_STATES)[number];

export const NON_TERMINAL_HOLD_STATES = [
  'degraded',
  'stalled',
  'needs_reconciliation',
] as const;

export type ProviderNormalizedStatus =
  | 'queued'
  | 'processing'
  | 'progress'
  | 'completed'
  | 'failed'
  | 'not_found'
  | 'unknown';

export type GenerationModality = 'image' | 'video' | 'other';

export type ReconciliationStatus =
  | 'none'
  | 'needed'
  | 'in_progress'
  | 'resolved'
  | 'manual_review';

export type GenerationOrchestratorMode = 'off' | 'on';

export interface ProviderJobRecord {
  id: string;
  task_id: string;
  attempt_id: string;
  stage_key: string;
  stage_index: number;
  workflow_instance_id: string | null;
  provider: string;
  provider_job_id: string | null;
  modality: GenerationModality;
  state: GenerationState;
  last_provider_state: string | null;
  last_progress_fingerprint: string | null;
  last_progress_at: string | null;
  next_check_at: string | null;
  poll_count: number;
  lease_owner: string | null;
  lease_token: string | null;
  lease_expires_at: string | null;
  idempotency_key: string;
  submitted_at: string | null;
  completed_at: string | null;
  last_error_class: string | null;
  reconciliation_status: ReconciliationStatus;
  safety_horizon_at: string | null;
  artifact_url_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface GenerationWorkflowParams {
  task_id: string;
  crew_id: string;
  user_id: string;
  attempt_id: string;
  input?: { asset_ids?: string[]; text?: string; preserve_mode?: boolean };
}

export function isTerminalGenerationState(state: string): state is TerminalGenerationState {
  return (TERMINAL_GENERATION_STATES as readonly string[]).includes(state);
}

export function holdsReservation(state: GenerationState): boolean {
  return !isTerminalGenerationState(state) || state === 'succeeded';
}

/** Succeeded holds until capture; failed/cancelled release. Non-terminal always hold. */
export function mayReleaseReservation(state: GenerationState): boolean {
  return state === 'failed' || state === 'cancelled';
}

export function mayCaptureReservation(state: GenerationState): boolean {
  return state === 'succeeded';
}
