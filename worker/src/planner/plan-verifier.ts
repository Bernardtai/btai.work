/**
 * PlanVerifier — server-side crew_plan validation (Spec §2.B).
 * LLM may propose; this module is the final gate (fail-closed).
 */

import {
  HARD_STEP_CAP,
  MAX_PROMPT_LENGTH,
  validateSequentialHandoff,
  type HandoffValidationIssue,
} from '../execute/artifact-bus';
import { redactModelIds } from './validate';
import type { CrewDraftPlan, CrewDraftStepPlan, PlannerWorkerContext } from './types';

export type PlanVerifyIssue = {
  code:
    | HandoffValidationIssue['code']
    | 'SCHEMA_INVALID'
    | 'WORKER_NOT_ALLOWLISTED'
    | 'WORKER_NOT_AVAILABLE'
    | 'EMPTY_PLAN'
    | 'PROVIDER_LEAK'
    | 'STEP_SOFT_CAP'
    | 'MIME_INCOMPATIBLE'
    | 'CIRCUIT_OPEN'
    | 'MISSING_READS_WRITES';
  message: string;
  step_index?: number;
};

export type PlanVerifyResult =
  | { ok: true; plan: CrewDraftPlan; soft_step_warning?: boolean }
  | { ok: false; issues: PlanVerifyIssue[] };

export type PlanVerifierOptions = {
  allowlist: PlannerWorkerContext[];
  /** Seed artifacts already available (default user_input). */
  initialAvailable?: Iterable<string>;
  softStepCap?: number;
  hardStepCap?: number;
  maxPromptLength?: number;
};

const PROVIDER_LEAK =
  /\b(deepseek|gemini|gpt-4|claude|runware|openrouter|siliconflow|seedance|seedream|provider_model_id|model_route)\b/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

function asIdArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asNonEmptyString(item))
    .filter((item): item is string => Boolean(item))
    .slice(0, 16);
}

/** Schema-parse an untrusted planner payload into CrewDraftPlan (or null). */
export function parsePlannerPlanSchema(raw: unknown): CrewDraftPlan | null {
  if (!isRecord(raw)) return null;
  const planRoot =
    isRecord(raw.plan) ? raw.plan : raw;
  const title = asNonEmptyString(planRoot.title);
  if (!title) return null;
  const description =
    asNonEmptyString(planRoot.description) ?? asNonEmptyString(planRoot.summary) ?? '';
  const stepsRaw = planRoot.steps;
  if (!Array.isArray(stepsRaw) || stepsRaw.length === 0) return null;

  const steps: CrewDraftStepPlan[] = [];
  for (let i = 0; i < stepsRaw.length; i += 1) {
    const step = stepsRaw[i];
    if (!isRecord(step)) return null;
    const worker_ref = asNonEmptyString(step.worker_ref);
    if (!worker_ref) return null;
    const reads = asIdArray(step.reads);
    const writes = asIdArray(step.writes);
    // P0-3 / P1-6: never invent reads/writes — missing → schema invalid.
    if (reads.length === 0 || writes.length === 0) return null;
    steps.push({
      worker_ref,
      ...(asNonEmptyString(step.role_label)
        ? { role_label: redactModelIds(asNonEmptyString(step.role_label)!) }
        : {}),
      ...(asNonEmptyString(step.role_title)
        ? { role_title: redactModelIds(asNonEmptyString(step.role_title)!) }
        : {}),
      ...(asNonEmptyString(step.prompt)
        ? { prompt: redactModelIds(asNonEmptyString(step.prompt)!) }
        : {}),
      reads,
      writes,
      ...(asNonEmptyString(step.expected_input)
        ? { expected_input: asNonEmptyString(step.expected_input)! }
        : {}),
      ...(asNonEmptyString(step.expected_output)
        ? { expected_output: asNonEmptyString(step.expected_output)! }
        : {}),
      ...(isRecord(step.config) ? { config: step.config } : {}),
    });
  }

  return {
    title: redactModelIds(title).slice(0, 80),
    description: redactModelIds(description).slice(0, 500),
    steps,
  };
}

/**
 * Verify a crew plan against allowlist + handoff graph + prompt safety.
 * Fail-closed: any issue → ok:false (no silent rewrite).
 */
export function verifyCrewPlan(
  plan: CrewDraftPlan | null | undefined,
  options: PlanVerifierOptions,
): PlanVerifyResult {
  const issues: PlanVerifyIssue[] = [];
  if (!plan || !Array.isArray(plan.steps) || plan.steps.length === 0) {
    return { ok: false, issues: [{ code: 'EMPTY_PLAN', message: 'Plan has no steps.' }] };
  }

  const hardCap = options.hardStepCap ?? HARD_STEP_CAP;
  const softCap = options.softStepCap ?? 4;
  const maxPrompt = options.maxPromptLength ?? MAX_PROMPT_LENGTH;
  const allowByRef = new Map(options.allowlist.map((w) => [w.worker_ref, w]));

  if (plan.steps.length > hardCap) {
    issues.push({
      code: 'STEP_HARD_CAP',
      message: `Plan exceeds hard step cap (${hardCap}).`,
    });
  }

  const softWarning = plan.steps.length > softCap;

  for (let i = 0; i < plan.steps.length; i += 1) {
    const step = plan.steps[i]!;
    if (!step.worker_ref?.trim()) {
      issues.push({
        code: 'MISSING_WORKER_REF',
        message: 'Step missing worker_ref.',
        step_index: i,
      });
      continue;
    }
    const reads = step.reads ?? [];
    const writes = step.writes ?? [];
    if (reads.length === 0 || writes.length === 0) {
      issues.push({
        code: 'MISSING_READS_WRITES',
        message: 'Step missing required non-empty reads[] and writes[].',
        step_index: i,
      });
    }
    const worker = allowByRef.get(step.worker_ref);
    if (!worker) {
      issues.push({
        code: 'WORKER_NOT_ALLOWLISTED',
        message: `worker_ref not in runtime-ready allowlist.`,
        step_index: i,
      });
    } else {
      if (worker.available === false || worker.runtime_ready === false) {
        issues.push({
          code: 'WORKER_NOT_AVAILABLE',
          message: 'Worker is not currently available.',
          step_index: i,
        });
      }
      if (worker.circuit_open === true) {
        issues.push({
          code: 'CIRCUIT_OPEN',
          message: 'Worker circuit is open; plan rejected.',
          step_index: i,
        });
      }
      // MIME compatibility: if step declares expected_output mime-like, check worker io_contract.
      const expected = (step.expected_output ?? '').trim().toLowerCase();
      if (expected.includes('/') && worker.io_contract?.output_mimes?.length) {
        const ok = worker.io_contract.output_mimes.some(
          (m) => m.toLowerCase() === expected || expected.startsWith(m.split('/')[0]!),
        );
        if (!ok) {
          issues.push({
            code: 'MIME_INCOMPATIBLE',
            message: `Step expected_output ${expected} incompatible with worker output_mimes.`,
            step_index: i,
          });
        }
      }
    }

    const prompt = step.prompt ?? '';
    if (!prompt.trim()) {
      issues.push({
        code: 'EMPTY_PROMPT',
        message: 'Step prompt is empty.',
        step_index: i,
      });
    } else if (prompt.length > maxPrompt) {
      issues.push({
        code: 'PROMPT_TOO_LONG',
        message: `Prompt exceeds ${maxPrompt} chars.`,
        step_index: i,
      });
    }
    if (PROVIDER_LEAK.test(prompt) || PROVIDER_LEAK.test(step.role_label ?? '')) {
      issues.push({
        code: 'PROVIDER_LEAK',
        message: 'Step leaks provider/model identifiers.',
        step_index: i,
      });
    }
  }

  const handoff = validateSequentialHandoff(
    plan.steps.map((s) => ({
      worker_ref: s.worker_ref ?? '',
      role_label: s.role_label,
      prompt: s.prompt ?? '',
      reads: s.reads ?? [],
      writes: s.writes ?? [],
    })),
    options.initialAvailable ?? ['user_input'],
  );
  if (!handoff.ok) {
    for (const issue of handoff.issues) {
      issues.push({
        code: issue.code,
        message: issue.message,
        step_index: issue.step_index,
      });
    }
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    plan,
    ...(softWarning || handoff.ok && handoff.soft_step_warning
      ? { soft_step_warning: true }
      : {}),
  };
}

/** Parse raw LLM JSON then verify — single entry for server gate. */
export function verifyPlannerOutput(
  raw: unknown,
  options: PlanVerifierOptions,
): PlanVerifyResult {
  const rawDump = typeof raw === 'string' ? raw : JSON.stringify(raw ?? null);
  if (PROVIDER_LEAK.test(rawDump)) {
    return {
      ok: false,
      issues: [
        {
          code: 'PROVIDER_LEAK',
          message: 'Planner output contains provider/model identifiers.',
        },
      ],
    };
  }
  const parsed = parsePlannerPlanSchema(raw);
  if (!parsed) {
    return {
      ok: false,
      issues: [{ code: 'SCHEMA_INVALID', message: 'Planner output failed schema validation.' }],
    };
  }
  return verifyCrewPlan(parsed, options);
}
