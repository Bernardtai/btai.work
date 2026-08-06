/**
 * Scripted planner adapter — TEST / MOCK only.
 * Maps IntentBrief → crew_plan from catalog capabilities.
 * MUST NOT use language-specific keyword routing.
 *
 * Production code paths must not import fixtures from this module's fixture maps;
 * inject via PlannerService seam instead.
 */

import { compileSemanticSkeleton, mergeSemanticSkeleton } from './modality-compiler';
import {
  emptyIntentBrief,
  intentBriefToSessionBrief,
  isIntentReadyToConfirm,
  nextGrillField,
  parseIntentBrief,
  sessionBriefToIntentBrief,
  type IntentBrief,
} from './intent-brief';
import { isCrewConfirmText } from './confirm-text';
import { finalizeCrewDraftPlan } from './draft-pipeline';
import type {
  CrewDraftInput,
  CrewDraftResult,
  PlannerResult,
  PlannerService,
  PlannerTurnInput,
  PlannerWorkerContext,
} from './types';
import { normalizeConfirmedBrief } from './session-brief';

export type ScriptedIntentFixture = {
  /** Exact fixture key — preferred match target for tests/MOCK. */
  fixture_key?: string;
  /** Exact userText match only (no prefix/fuzzy). */
  userText: string;
  brief: Partial<IntentBrief> | IntentBrief;
};

export type ScriptedPlannerOptions = {
  /** Multilingual prompts that resolve to the same IntentBrief shape. */
  fixtures?: ScriptedIntentFixture[];
  /** Optional override: always return this brief after first message. */
  fixedBrief?: IntentBrief;
};

function fixtureBriefFor(text: string, fixtures: ScriptedIntentFixture[]): IntentBrief | null {
  const trimmed = text.trim();
  const hit = fixtures.find(
    (f) =>
      f.userText === trimmed ||
      (f.fixture_key ? trimmed === `__FIXTURE__:${f.fixture_key}` || trimmed === f.fixture_key : false),
  );
  if (!hit) return null;
  return parseIntentBrief(hit.brief);
}

function grillForField(
  field: ReturnType<typeof nextGrillField>,
): Extract<PlannerResult, { kind: 'need_clarification' }> {
  const copy: Record<
    string,
    { question: string; recommendation: string; options: Array<{ id: string; label: string }> }
  > = {
    deliverable: {
      question: 'What should we deliver?',
      recommendation: 'PDF document',
      options: [
        { id: 'pdf', label: 'PDF' },
        { id: 'image', label: 'Image' },
        { id: 'video', label: 'Short video' },
      ],
    },
    content_topic: {
      question: 'What is the topic?',
      recommendation: 'Use your stated subject',
      options: [
        { id: 'keep', label: 'Keep current topic' },
        { id: 'other', label: 'Something else' },
      ],
    },
    style_media: {
      question: 'What style or media constraints?',
      recommendation: 'Clear editorial style',
      options: [
        { id: 'editorial', label: 'Editorial' },
        { id: 'plain', label: 'Plain / text-first' },
        { id: 'illustrated', label: 'With illustrations' },
      ],
    },
    scale: {
      question: 'What length or scale?',
      recommendation: 'About two pages',
      options: [
        { id: 'short', label: 'Short' },
        { id: 'medium', label: 'Medium' },
        { id: 'long', label: 'Long' },
      ],
    },
    confirm: {
      question: 'Does this look right? Confirm to build the crew.',
      recommendation: 'Ready to build',
      options: [{ id: 'confirm', label: 'Ready — build crew' }],
    },
  };
  const key = field ?? 'deliverable';
  const c = copy[key] ?? copy.deliverable!;
  return {
    kind: 'need_clarification',
    question: c.question,
    recommendation: c.recommendation,
    options: c.options,
    questions: [c.question],
    brief_field: key === 'confirm' ? 'confirm' : key,
    build_crew_cta: false,
  };
}

/**
 * Create a scripted PlannerService.
 * Intent comes from fixtures / fixedBrief / prior sessionBrief — never keyword regex on userText.
 */
export function createScriptedPlanner(options: ScriptedPlannerOptions = {}): PlannerService {
  const fixtures = options.fixtures ?? [];

  return {
    async runTurn(input: PlannerTurnInput): Promise<PlannerResult> {
      const fromFixture = fixtureBriefFor(input.userText.trim(), fixtures);
      const prior = input.sessionBrief
        ? sessionBriefToIntentBrief(input.sessionBrief)
        : emptyIntentBrief();
      let brief = options.fixedBrief
        ? parseIntentBrief(options.fixedBrief, prior)
        : fromFixture
          ? parseIntentBrief(fromFixture, prior)
          : prior;

      if (isCrewConfirmText(input.userText) && isIntentReadyToConfirm(brief)) {
        brief = parseIntentBrief({
          ...brief,
          confirmation: { ready: true, confirmed: true },
        });
        return {
          kind: 'no_match',
          summary: brief.goal || 'Ready to build crew',
          build_crew_cta: true,
          brief: intentBriefToSessionBrief(brief),
          confidence: brief.confidence ?? 0.9,
        };
      }

      const field = nextGrillField(brief);
      if (field && field !== 'confirm') {
        const grill = grillForField(field);
        return {
          ...grill,
          brief: intentBriefToSessionBrief(brief),
          confidence: brief.confidence ?? 0.5,
        };
      }
      if (field === 'confirm') {
        const grill = grillForField('confirm');
        return {
          ...grill,
          brief: intentBriefToSessionBrief({
            ...brief,
            confirmation: { ready: true, confirmed: false },
          }),
          confidence: brief.confidence ?? 0.85,
        };
      }

      return {
        kind: 'no_match',
        summary: brief.goal || 'Ready to build crew',
        build_crew_cta: true,
        brief: intentBriefToSessionBrief({
          ...brief,
          confirmation: { ready: true, confirmed: true },
        }),
        confidence: brief.confidence ?? 0.9,
      };
    },

    async draftCrew(input: CrewDraftInput): Promise<CrewDraftResult> {
      const allowlist = input.workerAllowlist;
      if (allowlist.length === 0) {
        return {
          kind: 'capability_gap',
          message: 'No published workers are available to draft a crew right now.',
        };
      }

      const session =
        input.confirmedBrief ??
        (options.fixedBrief ? intentBriefToSessionBrief(options.fixedBrief) : null);
      if (!session?.confirmed) {
        return {
          kind: 'need_clarification',
          question: 'Confirm the brief before drafting a crew.',
          questions: ['Confirm the brief before drafting a crew.'],
          recommendation: 'Confirm when ready',
          options: [{ id: 'confirm', label: 'Ready — build crew' }],
        };
      }

      const intent = sessionBriefToIntentBrief(normalizeConfirmedBrief(session), {
        goal: input.requirementSummary,
      });
      const compiled = compileSemanticSkeleton(session, allowlist);
      if (compiled.kind === 'capability_gap') return compiled;
      if (compiled.kind === 'free_draft') {
        return {
          kind: 'capability_gap',
          message:
            'No modality skeleton covers this confirmed brief with the current allowlist.',
        };
      }

      let plan = compiled.plan;
      if (input.semanticSkeleton) {
        plan = mergeSemanticSkeleton(input.semanticSkeleton, plan);
      }
      const finalized = finalizeCrewDraftPlan(
        { kind: 'crew_plan', ...plan },
        { allowlist, brief: intent },
      );
      if (!finalized.ok) return finalized.result;
      return finalized.result;
    },
  };
}

/** Build identical IntentBrief for multilingual prompt variants (tests). */
export function multilingualIllustratedPdfBrief(
  topic: string,
  scale: string,
): IntentBrief {
  return parseIntentBrief({
    goal: `${topic} → illustrated PDF`,
    deliverable: 'pdf',
    deliverables: ['pdf'],
    goals: {
      research: false,
      text: true,
      image: true,
      video: false,
      document: true,
      transform: false,
    },
    content_topic: topic,
    style_media: 'illustrated editorial',
    scale,
    constraints: { format: 'pdf', image_count: '2-3', pages: '2' },
    quality_bar: 'Readable PDF with embedded illustrations',
    confirmation: { ready: true, confirmed: false },
    confidence: 0.92,
    unknowns: [],
  });
}

export type AllowlistPick = PlannerWorkerContext;
