/**
 * Token / latency budget for document_proposal.
 * Clear deterministic path: 0 Crew-planning LLM calls.
 * Otherwise at most 1 structured planning call with compact prompt.
 * Enforcement returns typed failure — not telemetry-only.
 */

export const DOCUMENT_PROPOSAL_BUDGET = {
  task_class: 'document_proposal',
  max_crew_planning_llm_calls_clear_path: 0,
  max_crew_planning_llm_calls_when_needed: 1,
  /** Compact contract + attachment excerpts only — not raw chat/attachment full text. */
  max_planner_prompt_bytes: 24_000,
  max_attachment_excerpt_chars: 6_000,
  /** Soft latency proxy ceilings (ms) for confirm/planner — local deterministic only unless noted. */
  max_time_to_confirm_ms: 8_000,
  max_planner_latency_ms: 12_000,
} as const;

export type PlannerBudgetObservation = {
  task_class: string;
  path: 'clear_deterministic' | 'structured_planning_llm';
  crew_planning_llm_calls: number;
  input_tokens?: number;
  output_tokens?: number;
  prompt_bytes: number;
  time_to_confirm_ms?: number;
  /** When true, latency fields are local deterministic proxies — not production live. */
  latency_is_local_proxy?: boolean;
  planner_latency_ms?: number;
};

export type PlannerBudgetResult = {
  ok: boolean;
  violations: string[];
  observation: PlannerBudgetObservation;
  code?: 'PLANNER_BUDGET_EXCEEDED';
};

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function observePlannerBudget(
  observation: PlannerBudgetObservation,
): PlannerBudgetResult {
  const violations: string[] = [];
  const b = DOCUMENT_PROPOSAL_BUDGET;

  if (observation.task_class !== b.task_class) {
    return { ok: true, violations: [], observation };
  }

  if (observation.path === 'clear_deterministic') {
    if (observation.crew_planning_llm_calls > b.max_crew_planning_llm_calls_clear_path) {
      violations.push(
        `clear_path_llm_calls=${observation.crew_planning_llm_calls} > ${b.max_crew_planning_llm_calls_clear_path}`,
      );
    }
    // No provider payload on clear path — do not fail on unused history/allowlist bytes.
  } else {
    if (observation.crew_planning_llm_calls > b.max_crew_planning_llm_calls_when_needed) {
      violations.push(
        `planning_llm_calls=${observation.crew_planning_llm_calls} > ${b.max_crew_planning_llm_calls_when_needed}`,
      );
    }
    if (observation.prompt_bytes > b.max_planner_prompt_bytes) {
      violations.push(
        `prompt_bytes=${observation.prompt_bytes} > ${b.max_planner_prompt_bytes}`,
      );
    }
  }
  if (
    observation.time_to_confirm_ms != null &&
    observation.time_to_confirm_ms > b.max_time_to_confirm_ms
  ) {
    violations.push(
      `time_to_confirm_ms=${observation.time_to_confirm_ms} > ${b.max_time_to_confirm_ms}`,
    );
  }
  if (
    observation.planner_latency_ms != null &&
    observation.planner_latency_ms > b.max_planner_latency_ms
  ) {
    violations.push(
      `planner_latency_ms=${observation.planner_latency_ms} > ${b.max_planner_latency_ms}`,
    );
  }

  return {
    ok: violations.length === 0,
    violations,
    observation,
    ...(violations.length ? { code: 'PLANNER_BUDGET_EXCEEDED' as const } : {}),
  };
}

/** Enforce budget before a Crew-planning LLM call — typed fail, not telemetry-only. */
export function enforcePlannerBudgetBeforeCall(
  observation: PlannerBudgetObservation,
): PlannerBudgetResult {
  return observePlannerBudget(observation);
}

/** Estimate prompt bytes from compact contract + capped UTF-8 excerpts (no raw dump). */
export function estimateCompactPromptBytes(parts: {
  contractJson: string;
  /** Prefer full excerpt text for accurate UTF-8 length. */
  attachmentExcerptText?: string;
  /** Test helper: approximate with ASCII 'x' repeated (then measured as UTF-8 bytes). */
  attachmentExcerptChars?: number;
}): number {
  const contractBytes = utf8ByteLength(parts.contractJson);
  let excerpt = parts.attachmentExcerptText ?? '';
  if (!excerpt && parts.attachmentExcerptChars != null) {
    excerpt = 'x'.repeat(
      Math.max(0, Math.min(parts.attachmentExcerptChars, DOCUMENT_PROPOSAL_BUDGET.max_attachment_excerpt_chars)),
    );
  }
  // Cap by Unicode code units first, then re-measure bytes (honest UTF-8).
  if (excerpt.length > DOCUMENT_PROPOSAL_BUDGET.max_attachment_excerpt_chars) {
    excerpt = excerpt.slice(0, DOCUMENT_PROPOSAL_BUDGET.max_attachment_excerpt_chars);
  }
  let excerptBytes = utf8ByteLength(excerpt);
  // If multi-byte chars still exceed byte budget portion, trim further.
  const maxExcerptBytes = DOCUMENT_PROPOSAL_BUDGET.max_attachment_excerpt_chars * 4;
  while (
    excerptBytes > Math.min(maxExcerptBytes, DOCUMENT_PROPOSAL_BUDGET.max_planner_prompt_bytes) &&
    excerpt.length > 0
  ) {
    excerpt = excerpt.slice(0, Math.floor(excerpt.length * 0.9));
    excerptBytes = utf8ByteLength(excerpt);
  }
  return contractBytes + excerptBytes;
}

export type DocumentProposalDraftBudgetDecision =
  | {
      action: 'clear_deterministic';
      observation: PlannerBudgetObservation;
      budget: PlannerBudgetResult;
    }
  | {
      action: 'allow_one_planning_llm';
      observation: PlannerBudgetObservation;
      budget: PlannerBudgetResult;
    }
  | {
      action: 'fail';
      code: 'PLANNER_BUDGET_EXCEEDED';
      budget: PlannerBudgetResult;
      message: string;
    };

/**
 * Exact-equivalent representation of fields serialized into the Crew-planning LLM request.
 * Must include requirementSummary / history / allowlist / confirmedBrief / skeleton —
 * not contract-only. Never dump raw attachment bytes or full trajectory.
 */
export type CrewDraftPlannerPayloadParts = {
  requirementSummary: string;
  history: Array<{ role: string; content: string }>;
  workerAllowlist: unknown[];
  confirmedBrief?: unknown;
  pdfDraftOptions?: unknown;
  semanticSkeleton?: unknown;
};

/** Stable JSON for UTF-8 byte accounting of the real draftCrew request body. */
export function serializeCrewDraftPlannerPayload(
  parts: CrewDraftPlannerPayloadParts,
): string {
  return JSON.stringify({
    requirementSummary: parts.requirementSummary,
    history: parts.history,
    workerAllowlist: parts.workerAllowlist,
    ...(parts.confirmedBrief !== undefined
      ? { confirmedBrief: parts.confirmedBrief }
      : {}),
    ...(parts.pdfDraftOptions !== undefined
      ? { pdfDraftOptions: parts.pdfDraftOptions }
      : {}),
    ...(parts.semanticSkeleton !== undefined
      ? { semanticSkeleton: parts.semanticSkeleton }
      : {}),
  });
}

export function measureCrewDraftPlannerPayloadBytes(
  parts: CrewDraftPlannerPayloadParts,
): number {
  return utf8ByteLength(serializeCrewDraftPlannerPayload(parts));
}

/**
 * Decide whether document_proposal may call Crew-planning LLM.
 * Clear skeleton path → 0 LLM. Otherwise at most 1 call if **full payload** fits.
 */
export function decideDocumentProposalDraftBudget(opts: {
  hasDeterministicSkeleton: boolean;
  promptBytes: number;
  plannedLlmCalls: number;
}): DocumentProposalDraftBudgetDecision {
  if (opts.hasDeterministicSkeleton) {
    const observation: PlannerBudgetObservation = {
      task_class: DOCUMENT_PROPOSAL_BUDGET.task_class,
      path: 'clear_deterministic',
      crew_planning_llm_calls: opts.plannedLlmCalls,
      prompt_bytes: opts.promptBytes,
      latency_is_local_proxy: true,
    };
    const budget = enforcePlannerBudgetBeforeCall(observation);
    if (!budget.ok || opts.plannedLlmCalls > 0) {
      return {
        action: 'fail',
        code: 'PLANNER_BUDGET_EXCEEDED',
        budget: {
          ...budget,
          ok: false,
          violations:
            opts.plannedLlmCalls > 0
              ? [
                  ...budget.violations,
                  `clear_path_forbids_llm planned=${opts.plannedLlmCalls}`,
                ]
              : budget.violations,
          code: 'PLANNER_BUDGET_EXCEEDED',
        },
        message:
          'document_proposal clear deterministic path forbids Crew-planning LLM or exceeds budget.',
      };
    }
    return { action: 'clear_deterministic', observation, budget };
  }

  const observation: PlannerBudgetObservation = {
    task_class: DOCUMENT_PROPOSAL_BUDGET.task_class,
    path: 'structured_planning_llm',
    crew_planning_llm_calls: opts.plannedLlmCalls,
    prompt_bytes: opts.promptBytes,
    latency_is_local_proxy: true,
  };
  const budget = enforcePlannerBudgetBeforeCall(observation);
  if (!budget.ok) {
    return {
      action: 'fail',
      code: 'PLANNER_BUDGET_EXCEEDED',
      budget,
      message: `document_proposal planner budget exceeded: ${budget.violations.join('; ')}`,
    };
  }
  return { action: 'allow_one_planning_llm', observation, budget };
}

export type StructuredCompleteMeterFields = {
  operation: string;
  systemPrompt: string;
  messages: Array<{ role: string; content: string }>;
  maxOutputTokens: number;
  temperature?: number;
  jsonSchema?: Record<string, unknown>;
  fallbackRepairInstruction?: string;
  sessionId?: string | null;
  ownerUserId?: string | null;
};

/** Canonical UTF-8 bytes of the exact fields passed to completeStructured (excludes parse fn). */
export function serializeStructuredCompleteMeterFields(
  fields: StructuredCompleteMeterFields,
): string {
  return JSON.stringify({
    operation: fields.operation,
    systemPrompt: fields.systemPrompt,
    messages: fields.messages,
    maxOutputTokens: fields.maxOutputTokens,
    ...(fields.temperature !== undefined ? { temperature: fields.temperature } : {}),
    ...(fields.jsonSchema !== undefined ? { jsonSchema: fields.jsonSchema } : {}),
    ...(fields.fallbackRepairInstruction !== undefined
      ? { fallbackRepairInstruction: fields.fallbackRepairInstruction }
      : {}),
    ...(fields.sessionId !== undefined ? { sessionId: fields.sessionId } : {}),
    ...(fields.ownerUserId !== undefined ? { ownerUserId: fields.ownerUserId } : {}),
  });
}

export function measureStructuredCompleteInputBytes(
  fields: StructuredCompleteMeterFields,
): number {
  return utf8ByteLength(serializeStructuredCompleteMeterFields(fields));
}

/** Enforce using abstract draft parts (tests / legacy). Prefer structured meter in production. */
export function enforceCrewDraftPayloadBudgetBeforeProviderCall(
  parts: CrewDraftPlannerPayloadParts,
  opts?: { hasDeterministicSkeleton?: boolean; plannedLlmCalls?: number },
): DocumentProposalDraftBudgetDecision {
  return decideDocumentProposalDraftBudget({
    hasDeterministicSkeleton: Boolean(opts?.hasDeterministicSkeleton),
    promptBytes: measureCrewDraftPlannerPayloadBytes(parts),
    plannedLlmCalls: opts?.plannedLlmCalls ?? 1,
  });
}

/** Enforce using the exact StructuredComplete meter fields before provider call. */
export function enforceStructuredCompleteBudgetBeforeProviderCall(
  fields: StructuredCompleteMeterFields,
  opts?: { hasDeterministicSkeleton?: boolean; plannedLlmCalls?: number },
): DocumentProposalDraftBudgetDecision {
  return decideDocumentProposalDraftBudget({
    hasDeterministicSkeleton: Boolean(opts?.hasDeterministicSkeleton),
    promptBytes: measureStructuredCompleteInputBytes(fields),
    plannedLlmCalls: opts?.plannedLlmCalls ?? 1,
  });
}
