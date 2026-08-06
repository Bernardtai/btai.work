import { HARD_STEP_CAP, SOFT_STEP_CAP, validateSequentialHandoff } from '../execute/artifact-bus';
import {
  localeFromUserText,
  localizedDraftClarification,
} from './language';
import { redactModelIds } from './validate';
import type {
  CrewDraftPlan,
  CrewDraftResult,
  CrewDraftStepPlan,
  PlannerClarificationOption,
  PlannerWorkerContext,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asNonEmptyString(item))
    .filter((item): item is string => Boolean(item))
    .map(redactModelIds)
    .slice(0, 8);
}

function asIdArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asNonEmptyString(item))
    .filter((item): item is string => Boolean(item))
    .slice(0, 16);
}

function parseOptions(raw: unknown): PlannerClarificationOption[] {
  if (!Array.isArray(raw)) return [];
  const out: PlannerClarificationOption[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = asNonEmptyString(item.id);
    const label = asNonEmptyString(item.label);
    if (!id || !label) continue;
    out.push({ id: redactModelIds(id).slice(0, 64), label: redactModelIds(label).slice(0, 120) });
    if (out.length >= 6) break;
  }
  return out;
}

function parseClarification(raw: Record<string, unknown>): CrewDraftResult | null {
  const question =
    asNonEmptyString(raw.question) ??
    (Array.isArray(raw.questions) ? asNonEmptyString(raw.questions[0]) : null);
  const questions = asStringArray(raw.questions);
  if (question && !questions.includes(question)) {
    questions.unshift(question);
  }
  if (questions.length === 0 && !question) return null;

  const recommendation = asNonEmptyString(raw.recommendation);
  const options = parseOptions(raw.options);
  const message = asNonEmptyString(raw.message) ?? asNonEmptyString(raw.summary);

  return {
    kind: 'need_clarification',
    questions: (questions.length ? questions : [question!]).slice(0, 1),
    ...(question ? { question: redactModelIds(question) } : {}),
    ...(recommendation ? { recommendation: redactModelIds(recommendation) } : {}),
    ...(options.length ? { options } : {}),
    ...(message ? { message: redactModelIds(message) } : {}),
  };
}

function parseStep(raw: unknown, index: number): CrewDraftStepPlan | null {
  if (!isRecord(raw)) return null;
  const workerRef = asNonEmptyString(raw.worker_ref) ?? undefined;
  const roleTitle =
    asNonEmptyString(raw.role_title) ??
    asNonEmptyString(raw.role) ??
    asNonEmptyString(raw.role_label) ??
    undefined;
  if (!workerRef && !roleTitle) return null;

  const abilities = asStringArray(raw.required_abilities);
  const tags = asStringArray(raw.search_tags);
  const required = [...abilities, ...tags];

  const reads = asIdArray(raw.reads);
  const writes = asIdArray(raw.writes);
  // Legacy drafts without reads/writes: seed sequential defaults.
  const effectiveReads =
    reads.length > 0 ? reads : index === 0 ? ['user_input'] : [`step_${index}_output`];
  const effectiveWrites = writes.length > 0 ? writes : [`step_${index + 1}_output`];

  return {
    ...(workerRef ? { worker_ref: workerRef } : {}),
    ...(roleTitle ? { role_title: roleTitle } : {}),
    ...(asNonEmptyString(raw.tier) ? { tier: asNonEmptyString(raw.tier)! } : {}),
    ...(asNonEmptyString(raw.role_label)
      ? { role_label: redactModelIds(asNonEmptyString(raw.role_label)!) }
      : roleTitle
        ? { role_label: redactModelIds(roleTitle) }
        : {}),
    ...(asNonEmptyString(raw.prompt)
      ? { prompt: redactModelIds(asNonEmptyString(raw.prompt)!) }
      : {}),
    reads: effectiveReads,
    writes: effectiveWrites,
    ...(asNonEmptyString(raw.expected_input)
      ? { expected_input: redactModelIds(asNonEmptyString(raw.expected_input)!) }
      : {}),
    ...(asNonEmptyString(raw.expected_output)
      ? { expected_output: redactModelIds(asNonEmptyString(raw.expected_output)!) }
      : {}),
    ...(required.length ? { required_abilities: required } : {}),
  };
}

/**
 * Parse LLM JSON for B-draft / crew_plan. Does not resolve workers — that is {@link resolveDraftPlan}.
 */
export function parseCrewDraftResult(raw: unknown): CrewDraftResult | null {
  if (!isRecord(raw)) return null;
  const kind = asNonEmptyString(raw.kind) ?? 'draft';

  if (kind === 'need_clarification') {
    return parseClarification(raw);
  }

  if (kind === 'capability_gap') {
    const message =
      asNonEmptyString(raw.message) ??
      asNonEmptyString(raw.summary) ??
      'Our published workers cannot cover this request yet.';
    const questions = asStringArray(raw.questions);
    return {
      kind: 'capability_gap',
      message: redactModelIds(message),
      ...(questions.length ? { questions: questions.slice(0, 5) } : {}),
    };
  }

  if (kind !== 'draft' && kind !== 'draft_plan' && kind !== 'crew_plan' && kind !== 'ok') {
    // Tolerate bare { title, description, steps } without kind.
    if (!asNonEmptyString(raw.title) || !Array.isArray(raw.steps)) return null;
  }

  const title = asNonEmptyString(raw.title);
  if (!title) return null;
  const description =
    asNonEmptyString(raw.description) ?? asNonEmptyString(raw.summary) ?? '';
  const stepsRaw = raw.steps;
  if (!Array.isArray(stepsRaw) || stepsRaw.length === 0) return null;

  if (stepsRaw.length > HARD_STEP_CAP) {
    return {
      kind: 'capability_gap',
      message: `Plans may have at most ${HARD_STEP_CAP} steps.`,
    };
  }

  const steps = stepsRaw
    .map((step, index) => parseStep(step, index))
    .filter((step): step is CrewDraftStepPlan => Boolean(step))
    .slice(0, HARD_STEP_CAP);
  if (steps.length === 0) return null;

  const plan: CrewDraftPlan = {
    title: redactModelIds(title).slice(0, 80),
    description: redactModelIds(description).slice(0, 500),
    steps,
  };
  return { kind: kind === 'crew_plan' ? 'crew_plan' : 'draft', plan };
}

export function safeDraftClarification(userText = ''): CrewDraftResult {
  const copy = localizedDraftClarification(localeFromUserText(userText));
  return {
    kind: 'need_clarification',
    question: copy.question,
    recommendation: copy.recommendation,
    options: copy.options,
    questions: [copy.question],
    message: copy.message ?? copy.question,
  };
}

/** Score allowlist worker against a draft step hint (role + abilities). */
export function scoreWorkerMatch(
  worker: PlannerWorkerContext,
  step: CrewDraftStepPlan,
): number {
  let score = 0;
  const roleHint = (step.role_title ?? step.role_label ?? '').trim().toLowerCase();
  const workerRole = worker.role_title.trim().toLowerCase();

  if (roleHint) {
    if (workerRole === roleHint) score += 50;
    else if (workerRole.includes(roleHint) || roleHint.includes(workerRole)) score += 30;
  }

  if (step.tier && worker.tier) {
    if (worker.tier.toLowerCase() === step.tier.trim().toLowerCase()) score += 15;
  }

  const hints = (step.required_abilities ?? []).map((h) => h.toLowerCase());
  if (hints.length > 0) {
    const hay = [
      ...Object.keys(worker.abilities),
      ...Object.values(worker.abilities).map((v) => String(v)),
      ...(worker.specialties ?? []),
      ...(worker.search_tags ?? []),
      ...(worker.input_modalities ?? []),
      ...(worker.output_modalities ?? []),
    ]
      .join(' ')
      .toLowerCase();

    for (const hint of hints) {
      if (hint.length < 2) continue;
      if (hay.includes(hint)) score += 8;
    }
  }

  return score;
}

export type ResolvedDraftStep = {
  worker_ref: string;
  role_label: string;
  prompt?: string;
  reads: string[];
  writes: string[];
  expected_input?: string;
  expected_output?: string;
  config?: Record<string, unknown>;
};

export type ResolveDraftOutcome =
  | {
      ok: true;
      title: string;
      description: string;
      steps: ResolvedDraftStep[];
      soft_step_warning?: boolean;
    }
  | { ok: false; result: CrewDraftResult };

/**
 * W-role+abilities: map draft steps onto runtime-ready allowlist only.
 * Unknown worker_ref or unmatched role → capability_gap (never invent tools).
 * Validates sequential artifact handoff (reads ⊆ available).
 */
export function resolveDraftPlan(
  plan: CrewDraftPlan,
  allowlist: PlannerWorkerContext[],
): ResolveDraftOutcome {
  if (allowlist.length === 0) {
    return {
      ok: false,
      result: {
        kind: 'capability_gap',
        message:
          'No runtime-ready workers are available to draft a crew right now. Try again later or pick a public crew.',
      },
    };
  }

  if (plan.steps.length > HARD_STEP_CAP) {
    return {
      ok: false,
      result: {
        kind: 'capability_gap',
        message: `Plans may have at most ${HARD_STEP_CAP} steps.`,
      },
    };
  }

  const byRef = new Map(allowlist.map((w) => [w.worker_ref, w]));
  const resolved: ResolvedDraftStep[] = [];
  const gaps: string[] = [];

  for (const [index, step] of plan.steps.entries()) {
    let worker: PlannerWorkerContext | undefined;

    if (step.worker_ref) {
      worker = byRef.get(step.worker_ref);
      if (!worker) {
        gaps.push(`Step ${index + 1}: worker is not in the runtime-ready catalog.`);
        continue;
      }
    } else {
      let best: { worker: PlannerWorkerContext; score: number } | null = null;
      for (const candidate of allowlist) {
        const score = scoreWorkerMatch(candidate, step);
        if (score <= 0) continue;
        if (!best || score > best.score) best = { worker: candidate, score };
      }
      if (!best || best.score < 20) {
        const role = step.role_title ?? step.role_label ?? 'unknown role';
        gaps.push(`Step ${index + 1}: no runtime-ready worker matches “${role}”.`);
        continue;
      }
      worker = best.worker;
    }

    const prompt = step.prompt?.trim() || `Complete the ${worker.role_title} step.`;
    const reads =
      step.reads && step.reads.length > 0
        ? step.reads
        : index === 0
          ? ['user_input']
          : [`step_${index}_output`];
    const writes =
      step.writes && step.writes.length > 0
        ? step.writes
        : [`step_${index + 1}_output`];

    resolved.push({
      worker_ref: worker.worker_ref,
      role_label: step.role_label?.trim() || worker.role_title,
      prompt,
      reads,
      writes,
      ...(step.expected_input ? { expected_input: step.expected_input } : {}),
      ...(step.expected_output ? { expected_output: step.expected_output } : {}),
      ...(step.config && typeof step.config === 'object' ? { config: step.config } : {}),
    });
  }

  if (gaps.length > 0 || resolved.length === 0) {
    return {
      ok: false,
      result: {
        kind: 'capability_gap',
        message: redactModelIds(
          gaps.length > 0
            ? `Cannot draft this crew with our runtime-ready roles yet. ${gaps.slice(0, 3).join(' ')}`
            : 'Cannot draft this crew with our runtime-ready roles yet.',
        ),
        questions: [
          'Can you rephrase using roles we already offer (researcher, writer, normalizer, etc.)?',
          'Would a smaller scope (fewer steps or a public crew) work?',
        ],
      },
    };
  }

  const handoff = validateSequentialHandoff(
    resolved.map((step) => ({
      worker_ref: step.worker_ref,
      role_label: step.role_label,
      prompt: step.prompt ?? '',
      reads: step.reads,
      writes: step.writes,
    })),
  );
  if (!handoff.ok) {
    return {
      ok: false,
      result: {
        kind: 'capability_gap',
        message: redactModelIds(
          `Invalid artifact handoff: ${handoff.issues
            .slice(0, 3)
            .map((i) => i.message)
            .join(' ')}`,
        ),
      },
    };
  }

  return {
    ok: true,
    title: plan.title,
    description: plan.description,
    steps: resolved,
    ...(handoff.soft_step_warning || resolved.length > SOFT_STEP_CAP
      ? { soft_step_warning: true }
      : {}),
  };
}
