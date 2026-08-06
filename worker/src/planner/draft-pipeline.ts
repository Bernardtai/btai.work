/**
 * Shared server draft finalize pipeline (P0-3).
 * All planner adapters (live / scripted / stub) MUST pass through here before persist.
 */

import {
  parsePlannerPlanSchema,
  verifyCrewPlan,
  type PlanVerifyIssue,
  type PlanVerifierOptions,
} from './plan-verifier';
import { enrichPlanWithWorkerInstructions } from './worker-instruction';
import type { IntentBrief } from './intent-brief';
import { sessionBriefToIntentBrief } from './intent-brief';
import type { CrewDraftPlan, CrewDraftResult, PlannerWorkerContext } from './types';
import type { SessionBrief } from './session-brief';

export type StrictParseResult =
  | { ok: true; plan: CrewDraftPlan }
  | { ok: false; issues: PlanVerifyIssue[] };

/**
 * Strict schema: every step MUST declare non-empty reads[] and writes[].
 * Legacy invention of default reads/writes is forbidden at this gate.
 */
export function parseStrictCrewDraftPlan(raw: unknown): StrictParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      issues: [{ code: 'SCHEMA_INVALID', message: 'Draft is not an object.' }],
    };
  }
  const root = raw as Record<string, unknown>;
  const planRoot =
    root.plan && typeof root.plan === 'object' && !Array.isArray(root.plan)
      ? (root.plan as Record<string, unknown>)
      : root;
  const stepsRaw = planRoot.steps;
  if (!Array.isArray(stepsRaw) || stepsRaw.length === 0) {
    return {
      ok: false,
      issues: [{ code: 'EMPTY_PLAN', message: 'Draft has no steps.' }],
    };
  }

  for (let i = 0; i < stepsRaw.length; i += 1) {
    const step = stepsRaw[i];
    if (!step || typeof step !== 'object' || Array.isArray(step)) {
      return {
        ok: false,
        issues: [{ code: 'SCHEMA_INVALID', message: 'Step is not an object.', step_index: i }],
      };
    }
    const s = step as Record<string, unknown>;
    const reads = s.reads;
    const writes = s.writes;
    if (!Array.isArray(reads) || reads.length === 0 || !Array.isArray(writes) || writes.length === 0) {
      return {
        ok: false,
        issues: [
          {
            code: 'SCHEMA_INVALID',
            message: 'Step missing required non-empty reads[] and writes[].',
            step_index: i,
          },
        ],
      };
    }
  }

  const parsed = parsePlannerPlanSchema(raw);
  if (!parsed) {
    return {
      ok: false,
      issues: [{ code: 'SCHEMA_INVALID', message: 'Draft failed schema parse.' }],
    };
  }
  return { ok: true, plan: parsed };
}

export type FinalizeDraftOptions = PlanVerifierOptions & {
  brief: IntentBrief | SessionBrief;
  /** When true, require enrich before accept (production default). */
  requireEnrich?: boolean;
};

export type FinalizeDraftResult =
  | { ok: true; plan: CrewDraftPlan; result: Extract<CrewDraftResult, { kind: 'crew_plan' }> }
  | { ok: false; issues: PlanVerifyIssue[]; result: Extract<CrewDraftResult, { kind: 'capability_gap' }> };

function asIntent(brief: IntentBrief | SessionBrief): IntentBrief {
  if ('confirmation' in brief && brief && typeof (brief as IntentBrief).confirmation === 'object') {
    return brief as IntentBrief;
  }
  return sessionBriefToIntentBrief(brief as SessionBrief);
}

/**
 * parse (strict) → enrich WorkerInstruction → verifyCrewPlan.
 * Fail-closed: any issue → capability_gap (never silent rewrite).
 */
export function finalizeCrewDraftPlan(
  raw: unknown,
  options: FinalizeDraftOptions,
): FinalizeDraftResult {
  const rawDump = typeof raw === 'string' ? raw : JSON.stringify(raw ?? null);
  if (
    /\b(deepseek|gemini|gpt-4|claude|runware|openrouter|siliconflow|seedance|seedream|provider_model_id|model_route)\b/i.test(
      rawDump,
    )
  ) {
    return {
      ok: false,
      issues: [
        {
          code: 'PROVIDER_LEAK',
          message: 'Draft contains provider/model identifiers.',
        },
      ],
      result: {
        kind: 'capability_gap',
        message: 'Draft contains provider/model identifiers.',
      },
    };
  }

  const strict = parseStrictCrewDraftPlan(raw);
  if (!strict.ok) {
    return {
      ok: false,
      issues: strict.issues,
      result: {
        kind: 'capability_gap',
        message: strict.issues.map((i) => i.message).join(' '),
      },
    };
  }

  const intent = asIntent(options.brief);
  const enriched = enrichPlanWithWorkerInstructions(strict.plan.steps, intent);
  const plan: CrewDraftPlan = {
    ...strict.plan,
    steps: enriched.steps,
  };

  if (options.requireEnrich !== false) {
    for (let i = 0; i < plan.steps.length; i += 1) {
      const prompt = plan.steps[i]!.prompt ?? '';
      if (!prompt.includes('<USER_DATA>') || !prompt.includes('ACCEPTANCE:')) {
        return {
          ok: false,
          issues: [
            {
              code: 'SCHEMA_INVALID',
              message: 'WorkerInstruction enrich missing required delimiters.',
              step_index: i,
            },
          ],
          result: {
            kind: 'capability_gap',
            message: 'Draft failed WorkerInstruction enrich gate.',
          },
        };
      }
    }
  }

  const verified = verifyCrewPlan(plan, options);
  if (!verified.ok) {
    return {
      ok: false,
      issues: verified.issues,
      result: {
        kind: 'capability_gap',
        message: verified.issues.map((i) => i.message).join(' '),
      },
    };
  }

  return {
    ok: true,
    plan: verified.plan,
    result: { kind: 'crew_plan', plan: verified.plan },
  };
}

/** Normalize LLM CrewDraftResult through the same gate. */
export function finalizeCrewDraftResult(
  draft: CrewDraftResult,
  options: FinalizeDraftOptions,
): CrewDraftResult {
  if (draft.kind === 'need_clarification' || draft.kind === 'capability_gap') {
    return draft;
  }
  const finalized = finalizeCrewDraftPlan(
    { kind: 'crew_plan', ...draft.plan, title: draft.plan.title, steps: draft.plan.steps },
    options,
  );
  return finalized.ok ? finalized.result : finalized.result;
}

export function allowlistFromWorkers(
  workers: PlannerWorkerContext[],
): PlannerWorkerContext[] {
  return workers;
}
