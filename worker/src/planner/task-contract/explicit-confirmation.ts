/**
 * Server-derived explicit confirmation — never trust planner/persisted brief.confirmed
 * as user authority for Task Contract elevation or requirement Receipts.
 */

import { isCrewConfirmText } from '../confirm-text';

export const EXPLICIT_CONFIRMATION_ACTION_VERSION = 1 as const;

export type ExplicitConfirmationActionKind =
  | 'validated_confirm_choice'
  | 'crew_confirm_text'
  | 'build_crew_cta';

/**
 * Typed confirmation action produced only by server validation of this turn’s user input.
 * Bound to session + turn + contract_hash to prevent replay onto a different contract.
 */
export type ExplicitConfirmationAction = {
  version: typeof EXPLICIT_CONFIRMATION_ACTION_VERSION;
  kind: ExplicitConfirmationActionKind;
  session_id: string;
  turn_id: string;
  /** SHA-256 hex of the contract being confirmed (pre-elevation projection). */
  contract_hash: string;
  issued_at: string;
  choice_id?: string;
};

export type ExplicitConfirmationValidation =
  | { ok: true }
  | {
      ok: false;
      code:
        | 'EXPLICIT_CONFIRMATION_MISSING'
        | 'EXPLICIT_CONFIRMATION_VERSION'
        | 'EXPLICIT_CONFIRMATION_SESSION_MISMATCH'
        | 'EXPLICIT_CONFIRMATION_TURN_MISMATCH'
        | 'EXPLICIT_CONFIRMATION_CONTRACT_MISMATCH'
        | 'EXPLICIT_CONFIRMATION_KIND_MISMATCH'
        | 'EXPLICIT_CONFIRMATION_INVALID_KIND';
      message: string;
    };

const CONFIRM_CHOICE_IDS = new Set(['confirm', 'ready', 'yes']);

export function createExplicitConfirmationAction(opts: {
  kind: ExplicitConfirmationActionKind;
  session_id: string;
  turn_id: string;
  contract_hash: string;
  choice_id?: string;
  issued_at?: string;
}): ExplicitConfirmationAction {
  return {
    version: EXPLICIT_CONFIRMATION_ACTION_VERSION,
    kind: opts.kind,
    session_id: opts.session_id,
    turn_id: opts.turn_id,
    contract_hash: opts.contract_hash,
    issued_at: opts.issued_at ?? new Date().toISOString(),
    ...(opts.choice_id ? { choice_id: opts.choice_id } : {}),
  };
}

/**
 * Derive action from server-validated turn inputs only.
 * Planner confirmed / persisted brief.confirmed are intentionally ignored.
 */
export function deriveExplicitConfirmationActionFromTurn(opts: {
  session_id: string;
  turn_id: string;
  contract_hash: string;
  pending_brief_field?: string | null;
  /** Set only when validateGrillChoice already succeeded this turn. */
  validated_choice_id?: string | null;
  user_content?: string;
  /** True when this request is the build-crew CTA endpoint. */
  build_crew_cta?: boolean;
}): ExplicitConfirmationAction | null {
  if (!opts.session_id?.trim() || !opts.turn_id?.trim() || !opts.contract_hash?.trim()) {
    return null;
  }

  if (opts.build_crew_cta) {
    return createExplicitConfirmationAction({
      kind: 'build_crew_cta',
      session_id: opts.session_id,
      turn_id: opts.turn_id,
      contract_hash: opts.contract_hash,
    });
  }

  const choiceId = opts.validated_choice_id?.trim().toLowerCase() ?? '';
  if (
    opts.pending_brief_field === 'confirm' &&
    choiceId &&
    CONFIRM_CHOICE_IDS.has(choiceId)
  ) {
    return createExplicitConfirmationAction({
      kind: 'validated_confirm_choice',
      session_id: opts.session_id,
      turn_id: opts.turn_id,
      contract_hash: opts.contract_hash,
      choice_id: choiceId,
    });
  }

  if (opts.user_content && isCrewConfirmText(opts.user_content)) {
    return createExplicitConfirmationAction({
      kind: 'crew_confirm_text',
      session_id: opts.session_id,
      turn_id: opts.turn_id,
      contract_hash: opts.contract_hash,
    });
  }

  return null;
}

export function validateExplicitConfirmationAction(opts: {
  action: ExplicitConfirmationAction | null | undefined;
  session_id: string;
  /** Required — prevents replaying an action onto a different turn. */
  turn_id: string;
  contract_hash: string;
  /** When set, action.kind must match (e.g. build_crew_cta on CTA path). */
  expected_kind?: ExplicitConfirmationActionKind;
}): ExplicitConfirmationValidation {
  if (!opts.action) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_MISSING',
      message: 'Explicit confirmation action is required for user authority elevation.',
    };
  }
  if (opts.action.version !== EXPLICIT_CONFIRMATION_ACTION_VERSION) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_VERSION',
      message: 'Unsupported explicit confirmation action version.',
    };
  }
  if (opts.action.session_id !== opts.session_id) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_SESSION_MISMATCH',
      message: 'Confirmation action session_id does not match current session.',
    };
  }
  if (!opts.turn_id?.trim() || opts.action.turn_id !== opts.turn_id) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_TURN_MISMATCH',
      message: 'Confirmation action turn_id does not match current turn (stale/replayed).',
    };
  }
  if (opts.action.contract_hash !== opts.contract_hash) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_CONTRACT_MISMATCH',
      message:
        'Confirmation action contract_hash does not match current contract (stale/replayed).',
    };
  }
  if (
    opts.action.kind !== 'validated_confirm_choice' &&
    opts.action.kind !== 'crew_confirm_text' &&
    opts.action.kind !== 'build_crew_cta'
  ) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_INVALID_KIND',
      message: 'Unknown explicit confirmation kind.',
    };
  }
  if (opts.expected_kind != null && opts.action.kind !== opts.expected_kind) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_KIND_MISMATCH',
      message: `Confirmation action kind=${opts.action.kind} does not match expected ${opts.expected_kind}.`,
    };
  }
  return { ok: true };
}
