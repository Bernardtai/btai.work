/**
 * Task Contract Lite (v1) — focused on document_proposal; not a full control plane.
 * Deterministic serialize + hash; SessionBrief remains a compatibility projection.
 */

import type { SessionBrief } from '../session-brief';
import { emptyBrief, emptyGoals } from '../session-brief';
import {
  type ExplicitConfirmationAction,
  validateExplicitConfirmationAction,
} from './explicit-confirmation';

export const TASK_CONTRACT_VERSION = 1 as const;
export const DOCUMENT_PROPOSAL_TASK_CLASS = 'document_proposal' as const;

export type RequirementSource =
  | 'user'
  | 'attachment'
  | 'user_memory'
  | 'system_default'
  | 'inferred';

export type RequirementAuthority = 'control' | 'evidence' | 'hint';
export type RequirementStatus = 'confirmed' | 'provisional' | 'rejected' | 'stale';

/** Every key requirement fact carries provenance — attachment evidence stays untrusted. */
export type RequirementFact<T = string> = {
  value: T;
  source: RequirementSource;
  source_ref: string | null;
  confidence: number;
  authority: RequirementAuthority;
  status: RequirementStatus;
};

export type TaskContractInput = {
  artifact_ref?: string;
  mime?: string;
  role: string;
  understanding_status: 'ready' | 'partial' | 'failed' | 'pending';
  /** Attachment projection — never elevated to control authority. */
  limitations?: string[];
  coverage?: string | null;
  parser?: { id: string; version: string } | null;
  understood_for?: string[];
  evidence_untrusted: true;
};

export type TaskContractDeliverable = {
  id: string;
  mime: string;
  purpose: string;
  required: boolean;
};

export type TaskContractLite = {
  version: typeof TASK_CONTRACT_VERSION;
  task_class: typeof DOCUMENT_PROPOSAL_TASK_CLASS | string;
  objective: RequirementFact<string>;
  inputs: TaskContractInput[];
  deliverables: TaskContractDeliverable[];
  must_include: RequirementFact<string>[];
  must_avoid: RequirementFact<string>[];
  preferences: {
    quality_tier: RequirementFact<'economy' | 'balanced' | 'premium'>;
    optimize_for: RequirementFact<'lowest_cost' | 'balanced' | 'highest_quality' | 'fast'>;
    max_credits?: RequirementFact<number>;
    latency_preference?: RequirementFact<'normal' | 'fast'>;
  };
  acceptance: RequirementFact<string>[];
  locale: 'en' | 'zh-TW' | 'zh-CN';
  /** Legacy boolean retained for SessionBrief / old paths. New authority = ConfirmationReceipt. */
  confirmed: boolean;
};

export type ConfirmationScope = 'requirement' | 'crew' | 'quote';

export type ConfirmationReceipt = {
  version: 1;
  scope: ConfirmationScope;
  contract_version: number;
  contract_hash: string;
  confirmed_at: string;
  /** Facts covered by this receipt (stable keys). */
  covered_fact_keys: string[];
};

/** Keys that invalidate confirmation when changed. */
export const CONFIRMATION_INVALIDATING_KEYS = [
  'objective',
  'inputs',
  'deliverables',
  'must_include',
  'must_avoid',
  'acceptance',
  'preferences.quality_tier',
  'preferences.optimize_for',
  'preferences.max_credits',
  'preferences.latency_preference',
] as const;

function sortedReplacer(_key: string, value: unknown): unknown {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(obj).sort()) {
      sorted[k] = obj[k];
    }
    return sorted;
  }
  return value;
}

/** Canonical JSON — key-sorted, stable for hash. */
export function serializeTaskContract(contract: TaskContractLite): string {
  return JSON.stringify(contract, sortedReplacer);
}

export async function hashTaskContract(contract: TaskContractLite): Promise<string> {
  const bytes = new TextEncoder().encode(serializeTaskContract(contract));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function fact<T>(
  value: T,
  source: RequirementSource,
  opts?: Partial<Omit<RequirementFact<T>, 'value' | 'source'>>,
): RequirementFact<T> {
  const authority: RequirementAuthority =
    opts?.authority ??
    (source === 'attachment'
      ? 'evidence'
      : source === 'inferred'
        ? 'hint'
        : source === 'user_memory'
          ? 'hint'
          : 'control');
  // Attachment / inferred evidence must never become control instructions.
  if (
    (source === 'attachment' || source === 'inferred') &&
    authority === 'control'
  ) {
    throw new Error('UNTRUSTED_SOURCE_CANNOT_BE_CONTROL');
  }
  if (source === 'attachment' && authority !== 'evidence') {
    throw new Error('ATTACHMENT_MUST_BE_EVIDENCE');
  }
  return {
    value,
    source,
    source_ref: opts?.source_ref ?? null,
    confidence: opts?.confidence ?? (source === 'user' ? 1 : source === 'system_default' ? 0.5 : 0.7),
    authority,
    status: opts?.status ?? (source === 'user' ? 'confirmed' : 'provisional'),
  };
}

export type AuthorityBoundaryResult =
  | { ok: true }
  | { ok: false; code: 'AUTHORITY_BOUNDARY_VIOLATION'; violations: string[] };

/** Runtime validator: attachment/inferred cannot hold user/control authority. */
export function validateRequirementAuthorityBoundary(
  contract: TaskContractLite,
): AuthorityBoundaryResult {
  const violations: string[] = [];
  const checkFact = (path: string, f: RequirementFact<unknown>) => {
    if (f.source === 'attachment' && f.authority !== 'evidence') {
      violations.push(`${path}: attachment must be evidence (got ${f.authority})`);
    }
    if (
      (f.source === 'attachment' || f.source === 'inferred') &&
      f.authority === 'control'
    ) {
      violations.push(`${path}: ${f.source} elevated to control`);
    }
  };
  checkFact('objective', contract.objective);
  for (const [i, f] of contract.must_include.entries()) checkFact(`must_include[${i}]`, f);
  for (const [i, f] of contract.must_avoid.entries()) checkFact(`must_avoid[${i}]`, f);
  for (const [i, f] of contract.acceptance.entries()) checkFact(`acceptance[${i}]`, f);
  checkFact('preferences.quality_tier', contract.preferences.quality_tier);
  checkFact('preferences.optimize_for', contract.preferences.optimize_for);
  if (contract.preferences.max_credits) {
    checkFact('preferences.max_credits', contract.preferences.max_credits);
  }
  if (contract.preferences.latency_preference) {
    checkFact('preferences.latency_preference', contract.preferences.latency_preference);
  }
  for (const [i, input] of contract.inputs.entries()) {
    if (input.evidence_untrusted !== true && input.role === 'reference_document') {
      violations.push(`inputs[${i}]: reference_document missing evidence_untrusted`);
    }
  }
  if (violations.length) {
    return { ok: false, code: 'AUTHORITY_BOUNDARY_VIOLATION', violations };
  }
  return { ok: true };
}

export function createDocumentProposalContract(input: {
  objective: string;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  deliverableMime?: string;
  mustInclude?: string[];
  mustAvoid?: string[];
  acceptance?: string[];
  qualityTier?: 'economy' | 'balanced' | 'premium';
  optimizeFor?: 'lowest_cost' | 'balanced' | 'highest_quality' | 'fast';
  inputs?: TaskContractInput[];
  confirmed?: boolean;
}): TaskContractLite {
  const mime =
    input.deliverableMime ??
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return {
    version: TASK_CONTRACT_VERSION,
    task_class: DOCUMENT_PROPOSAL_TASK_CLASS,
    objective: fact(input.objective, 'user'),
    inputs: input.inputs ?? [],
    deliverables: [
      {
        id: 'primary',
        mime,
        purpose: 'editable_business_proposal',
        required: true,
      },
    ],
    must_include: (input.mustInclude ?? []).map((v) => fact(v, 'user')),
    must_avoid: (input.mustAvoid ?? []).map((v) => fact(v, 'user')),
    preferences: {
      quality_tier: fact(input.qualityTier ?? 'balanced', 'system_default'),
      optimize_for: fact(input.optimizeFor ?? 'balanced', 'system_default'),
      latency_preference: fact('normal' as const, 'system_default'),
    },
    acceptance: (input.acceptance ?? ['Required sections present', 'Native DOCX structure']).map(
      (v) => fact(v, 'system_default'),
    ),
    locale: input.locale,
    confirmed: input.confirmed ?? false,
  };
}

/** Project Task Contract → SessionBrief V2 for dual-read compatibility. */
export function projectContractToSessionBrief(contract: TaskContractLite): SessionBrief {
  const deliverable =
    contract.deliverables[0]?.mime.includes('wordprocessingml')
      ? 'docx'
      : contract.deliverables[0]?.mime.includes('pdf')
        ? 'pdf'
        : contract.deliverables[0]?.id ?? 'document';
  const goals = emptyGoals();
  goals.document = true;
  goals.text = true;
  return {
    ...emptyBrief(),
    deliverable,
    deliverables: [deliverable],
    goals,
    content_topic: contract.objective.value,
    style_media: null,
    scale: null,
    constraints: {
      format: deliverable,
    },
    confirmed: contract.confirmed,
  };
}

/** Lazy upgrade: SessionBrief → minimal document_proposal contract.
 * Conservative: legacy brief fields have no verifiable provenance → inferred/hint.
 * Does NOT invent user/control authority. Caller must elevate via explicit confirmation.
 */
export function projectSessionBriefToContract(
  brief: SessionBrief,
  locale: 'en' | 'zh-TW' | 'zh-CN' = 'en',
): TaskContractLite {
  const format = (brief.constraints.format ?? brief.deliverable ?? 'docx').toLowerCase();
  const mime =
    format === 'pdf'
      ? 'application/pdf'
      : format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : format === 'pptx'
          ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const objectiveValue = brief.content_topic ?? brief.deliverable ?? 'document proposal';
  return {
    version: TASK_CONTRACT_VERSION,
    task_class: DOCUMENT_PROPOSAL_TASK_CLASS,
    objective: fact(objectiveValue, 'inferred', {
      authority: 'hint',
      status: 'provisional',
      confidence: 0.4,
      source_ref: 'session_brief_legacy',
    }),
    inputs: [],
    deliverables: [
      {
        id: 'primary',
        mime,
        purpose: 'editable_business_proposal',
        required: true,
      },
    ],
    must_include: [],
    must_avoid: [],
    preferences: {
      quality_tier: fact('balanced' as const, 'system_default'),
      optimize_for: fact('balanced' as const, 'system_default'),
      latency_preference: fact('normal' as const, 'system_default'),
    },
    acceptance: [
      fact('Required sections present', 'system_default'),
      fact('Native DOCX structure', 'system_default'),
    ],
    locale,
    confirmed: brief.confirmed,
  };
}

export type RequirementReceiptGate =
  | { ok: true }
  | { ok: false; code: 'REQUIREMENT_CONTROL_FACT_MISSING'; message: string };

/**
 * Requirement ConfirmationReceipt may only cover user/control confirmed facts.
 * Legacy inferred/hint projections cannot auto-issue a valid requirement receipt.
 */
export function canIssueRequirementConfirmationReceipt(
  contract: TaskContractLite,
): RequirementReceiptGate {
  const o = contract.objective;
  if (
    o.source !== 'user' ||
    o.authority !== 'control' ||
    o.status !== 'confirmed'
  ) {
    return {
      ok: false,
      code: 'REQUIREMENT_CONTROL_FACT_MISSING',
      message:
        'Requirement ConfirmationReceipt requires typed user/control confirmed objective — legacy inferred/hint is insufficient.',
    };
  }
  return { ok: true };
}

/**
 * Explicit user confirmation action elevates provisional inferred objective to user/control.
 * Requires a server-derived ExplicitConfirmationAction bound to this contract hash.
 * Attachment inputs remain evidence_untrusted.
 */
export async function elevateContractWithExplicitUserConfirmation(
  contract: TaskContractLite,
  opts: {
    action: ExplicitConfirmationAction;
    session_id: string;
    turn_id: string;
    expected_kind?: ExplicitConfirmationAction['kind'];
  },
): Promise<TaskContractLite> {
  const contract_hash = await hashTaskContract(contract);
  const gate = validateExplicitConfirmationAction({
    action: opts.action,
    session_id: opts.session_id,
    turn_id: opts.turn_id,
    contract_hash,
    ...(opts.expected_kind ? { expected_kind: opts.expected_kind } : {}),
  });
  if (!gate.ok) {
    throw new Error(`${gate.code}:${gate.message}`);
  }
  return {
    ...contract,
    objective: {
      ...contract.objective,
      source: 'user',
      authority: 'control',
      status: 'confirmed',
      confidence: 1,
      source_ref:
        opts.action.kind === 'validated_confirm_choice'
          ? `explicit_choice:${opts.action.choice_id ?? 'confirm'}`
          : `explicit:${opts.action.kind}`,
    },
    confirmed: true,
  };
}

export async function issueConfirmationReceipt(opts: {
  contract: TaskContractLite;
  scope: ConfirmationScope;
  covered_fact_keys?: string[];
  confirmed_at?: string;
  /**
   * Required for requirement scope — planner/persisted brief.confirmed is insufficient.
   */
  explicitConfirmation?: ExplicitConfirmationAction;
  session_id?: string;
  turn_id?: string;
  /** Pre-elevation contract hash the action was bound to. */
  action_bound_contract_hash?: string;
  expected_kind?: ExplicitConfirmationAction['kind'];
}): Promise<ConfirmationReceipt> {
  const boundary = validateRequirementAuthorityBoundary(opts.contract);
  if (!boundary.ok) {
    throw new Error(`AUTHORITY_BOUNDARY_VIOLATION:${boundary.violations.join(';')}`);
  }
  if (opts.scope === 'requirement') {
    if (
      !opts.explicitConfirmation ||
      !opts.session_id ||
      !opts.turn_id ||
      !opts.action_bound_contract_hash
    ) {
      throw new Error(
        'EXPLICIT_CONFIRMATION_REQUIRED:Requirement ConfirmationReceipt requires a server-derived ExplicitConfirmationAction.',
      );
    }
    const actionGate = validateExplicitConfirmationAction({
      action: opts.explicitConfirmation,
      session_id: opts.session_id,
      turn_id: opts.turn_id,
      contract_hash: opts.action_bound_contract_hash,
      ...(opts.expected_kind ? { expected_kind: opts.expected_kind } : {}),
    });
    if (!actionGate.ok) {
      throw new Error(`${actionGate.code}:${actionGate.message}`);
    }
    const gate = canIssueRequirementConfirmationReceipt(opts.contract);
    if (!gate.ok) {
      throw new Error(`REQUIREMENT_CONTROL_FACT_MISSING:${gate.message}`);
    }
  }
  const contract_hash = await hashTaskContract(opts.contract);
  return {
    version: 1,
    scope: opts.scope,
    contract_version: opts.contract.version,
    contract_hash,
    confirmed_at: opts.confirmed_at ?? new Date().toISOString(),
    covered_fact_keys: opts.covered_fact_keys ?? [...CONFIRMATION_INVALIDATING_KEYS],
  };
}

export type ConfirmationValidation =
  | { ok: true }
  | {
      ok: false;
      code:
        | 'RECEIPT_MISSING'
        | 'RECEIPT_VERSION_MISMATCH'
        | 'CONTRACT_VERSION_MISMATCH'
        | 'SCOPE_MISMATCH'
        | 'HASH_MISMATCH'
        | 'TAMPERED_OR_STALE';
      message: string;
    };

/** Validate receipt against the current canonical contract (re-hashes internally). */
export async function validateConfirmationReceipt(opts: {
  receipt: ConfirmationReceipt | null | undefined;
  contract: TaskContractLite;
  scope: ConfirmationScope;
}): Promise<ConfirmationValidation> {
  if (!opts.receipt) {
    return { ok: false, code: 'RECEIPT_MISSING', message: 'No confirmation receipt.' };
  }
  if (opts.receipt.version !== 1) {
    return {
      ok: false,
      code: 'RECEIPT_VERSION_MISMATCH',
      message: `receipt.version=${opts.receipt.version}`,
    };
  }
  if (opts.receipt.contract_version !== opts.contract.version) {
    return {
      ok: false,
      code: 'CONTRACT_VERSION_MISMATCH',
      message: `receipt.contract_version=${opts.receipt.contract_version} current=${opts.contract.version}`,
    };
  }
  if (opts.receipt.scope !== opts.scope) {
    return {
      ok: false,
      code: 'SCOPE_MISMATCH',
      message: `receipt.scope=${opts.receipt.scope} expected=${opts.scope}`,
    };
  }
  const currentHash = await hashTaskContract(opts.contract);
  if (opts.receipt.contract_hash !== currentHash) {
    return {
      ok: false,
      code: 'HASH_MISMATCH',
      message: 'Contract hash does not match receipt (stale or tampered).',
    };
  }
  return { ok: true };
}

/** @deprecated Prefer validateConfirmationReceipt(contract). Kept for narrow hash checks in tests. */
export function isConfirmationValid(opts: {
  receipt: ConfirmationReceipt | null | undefined;
  contract_hash: string;
  scope: ConfirmationScope;
}): boolean {
  if (!opts.receipt) return false;
  if (opts.receipt.version !== 1) return false;
  if (opts.receipt.scope !== opts.scope) return false;
  if (opts.receipt.contract_hash !== opts.contract_hash) return false;
  return true;
}

/**
 * Any change affecting topology / attachment role / deliverable / budget / acceptance
 * invalidates the receipt (hash mismatch).
 */
export async function confirmationAfterMutation(
  previous: ConfirmationReceipt | null,
  nextContract: TaskContractLite,
  scope: ConfirmationScope,
): Promise<{ receipt: ConfirmationReceipt | null; invalidated: boolean }> {
  if (!previous) return { receipt: null, invalidated: false };
  const check = await validateConfirmationReceipt({
    receipt: previous,
    contract: nextContract,
    scope,
  });
  if (check.ok) return { receipt: previous, invalidated: false };
  return { receipt: null, invalidated: true };
}

/** Attachment evidence projection — always untrusted, never control. */
export function attachmentInputFromBriefAsset(asset: {
  asset_id: string;
  mime: string;
  status: 'ready' | 'partial' | 'failed' | 'pending' | 'unsupported';
  limitations: string[];
  title?: string;
  parser?: { id: string; version: string };
}): TaskContractInput {
  return {
    artifact_ref: asset.asset_id,
    mime: asset.mime,
    role: 'reference_document',
    understanding_status:
      asset.status === 'unsupported' ? 'failed' : (asset.status as TaskContractInput['understanding_status']),
    limitations: asset.limitations,
    coverage: asset.title ?? null,
    parser: asset.parser ?? null,
    understood_for: ['excerpt_evidence'],
    evidence_untrusted: true,
  };
}
