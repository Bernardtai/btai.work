import {
  localeFromUserText,
  localizedOutputClarification,
  localizedDraftClarification,
  localizedReadySummary,
  type PlannerContentLocale,
} from './language';
import { isCrewConfirmText } from './confirm-text';
import { compileSemanticSkeleton, mergeSemanticSkeleton } from './modality-compiler';
import {
  applyBriefDefaults,
  isBriefReadyToConfirm,
  normalizeConfirmedBrief,
  type SessionBrief,
} from './session-brief';
import { sessionBriefToIntentBrief } from './intent-brief';
import { finalizeCrewDraftPlan } from './draft-pipeline';
import type {
  CrewDraftInput,
  CrewDraftResult,
  PlannerMatchCrew,
  PlannerResult,
  PlannerService,
  PlannerTurnInput,
} from './types';
import { enforceStructuredCompleteBudgetBeforeProviderCall } from './task-contract/budget';
import { buildDraftCrewStructuredCompleteFields } from './draft-structured-input';

const CLARIFY_HINTS = /^(hi|hello|hey|幫我|帮我|你好|？|\?|help|什麼|什么|what)\b/i;

/**
 * Heuristic stub until A4 OpenRouter planner lands.
 * Grill → confirm → draft. Never auto-build without brief.confirmed.
 */
export function createPlannerStub(options?: {
  publicCrewIndex?: PlannerMatchCrew[];
}): PlannerService {
  void options;
  return {
    async runTurn(input: PlannerTurnInput): Promise<PlannerResult> {
      const text = input.userText.trim();
      const locale = localeFromUserText(text);
      const brief = input.sessionBrief;

      if (isCrewConfirmText(text) && brief && isBriefReadyToConfirm(brief)) {
        const filled = applyBriefDefaults(brief);
        return {
          kind: 'no_match',
          summary: localizedReadySummary(locale, 'specific'),
          build_crew_cta: true,
          brief: { ...filled, confirmed: true },
        };
      }

      if (!text || text.length < 8 || CLARIFY_HINTS.test(text)) {
        const copy = localizedOutputClarification(locale);
        return {
          kind: 'need_clarification',
          question: copy.question,
          recommendation: copy.recommendation,
          options: copy.options,
          questions: [copy.question],
          build_crew_cta: false,
        };
      }

      // Always grill unless brief is complete — server decides confirm/draft gate.
      if (brief && isBriefReadyToConfirm(brief) && isBriefFieldsFilled(brief)) {
        const filled = applyBriefDefaults(brief);
        return {
          kind: 'need_clarification',
          question:
            locale === 'zh-CN'
              ? '以上需求是否正确？点「建立 Crew」后我再起草。'
              : locale === 'zh-TW'
                ? '以上需求是否正確？點「建立 Crew」後我再起草。'
                : 'Does this look right? Tap Build Crew when you want me to draft the plan.',
          recommendation: localizedReadySummary(locale, 'specific'),
          options: [
            {
              id: 'confirm',
              label:
                locale === 'zh-CN'
                  ? '建立 Crew'
                  : locale === 'zh-TW'
                    ? '建立 Crew'
                    : 'Build Crew',
            },
          ],
          questions: [
            locale === 'zh-CN'
              ? '以上需求是否正确？点「建立 Crew」后我再起草。'
              : locale === 'zh-TW'
                ? '以上需求是否正確？點「建立 Crew」後我再起草。'
                : 'Does this look right? Tap Build Crew when you want me to draft the plan.',
          ],
          build_crew_cta: false,
          brief: { ...filled, confirmed: false },
        };
      }

      const copy = localizedOutputClarification(locale);
      return {
        kind: 'need_clarification',
        question: copy.question,
        recommendation: copy.recommendation,
        options: copy.options,
        questions: [copy.question],
        build_crew_cta: false,
        ...(brief ? { brief } : {}),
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

      const isDocumentProposal =
        Boolean(input.confirmedBrief?.goals?.document) ||
        (input.confirmedBrief?.deliverables ?? []).some((d) =>
          /docx|pdf|xlsx|pptx|document/i.test(String(d)),
        );
      if (isDocumentProposal) {
        const hasSkeleton = Boolean(input.semanticSkeleton);
        const budgetDecision = enforceStructuredCompleteBudgetBeforeProviderCall(
          buildDraftCrewStructuredCompleteFields(input),
          {
            hasDeterministicSkeleton: hasSkeleton,
            // Stub never calls an LLM provider; treat skeleton as 0-call clear path.
            plannedLlmCalls: 0,
          },
        );
        if (budgetDecision.action === 'fail') {
          return {
            kind: 'need_clarification',
            question: budgetDecision.message,
            questions: [budgetDecision.message],
            recommendation: 'Shorten history, allowlist context, or brief and retry.',
          };
        }
      }

      // Production-safe stub: plan only from typed confirmed brief goals / skeleton.
      // Language keyword routing (wantsPdf/T2i/…) is intentionally absent.
      const brief = input.confirmedBrief
        ? normalizeConfirmedBrief(input.confirmedBrief)
        : null;
      if (!brief?.confirmed) {
        const locale = localeFromUserText(input.requirementSummary);
        const copy = localizedDraftClarification(locale);
        return {
          kind: 'need_clarification',
          question: copy.question,
          recommendation: copy.recommendation,
          options: copy.options,
          questions: [copy.question],
          message: copy.message ?? copy.question,
        };
      }

      const compiled = input.semanticSkeleton
        ? { kind: 'skeleton' as const, plan: input.semanticSkeleton }
        : compileSemanticSkeleton(brief, allowlist);
      if (compiled.kind === 'capability_gap') return compiled;
      if (compiled.kind === 'free_draft') {
        return {
          kind: 'capability_gap',
          message:
            'No modality skeleton covers this confirmed brief with the current allowlist.',
        };
      }

      const intent = sessionBriefToIntentBrief(brief, {
        goal: input.requirementSummary,
      });
      const finalized = finalizeCrewDraftPlan(
        { kind: 'crew_plan', ...compiled.plan },
        { allowlist, brief: intent },
      );
      if (!finalized.ok) {
        return finalized.result;
      }
      return finalized.result;
    },
  };
}

function isBriefFieldsFilled(brief: SessionBrief): boolean {
  return Boolean(
    brief.deliverable?.trim() &&
      brief.content_topic?.trim() &&
      brief.style_media?.trim() &&
      brief.scale?.trim(),
  );
}

function replyLocaleFromResult(result: PlannerResult): PlannerContentLocale {
  const sample =
    result.kind === 'need_clarification'
      ? (result.question ?? result.questions[0] ?? result.recommendation ?? '')
      : result.kind === 'no_match'
        ? result.summary
        : result.kind === 'crew_plan'
          ? `${result.title} ${result.summary}`
          : '';
  return localeFromUserText(sample);
}

/** Render planner JSON into user-visible assistant text (no model IDs). */
export function formatPlannerReply(result: PlannerResult): string {
  const locale = replyLocaleFromResult(result);

  switch (result.kind) {
    case 'need_clarification': {
      const question = result.question ?? result.questions[0] ?? '';
      // Prefer question-only when recommended_choice_id is present — UI badges the option.
      if (result.recommended_choice_id?.trim() && result.options?.length) {
        return question;
      }
      const lines = [question];
      if (result.recommendation?.trim()) {
        lines.push(result.recommendation.trim());
      }
      return lines.filter(Boolean).join('\n\n');
    }
    case 'matches':
      return [
        locale === 'zh-CN'
          ? '这些公开 Crew 可能适合：'
          : locale === 'zh-TW'
            ? '這些公開 Crew 可能適合：'
            : 'Here are public crews that may fit:',
        ...result.crews.map((c, i) => `${i + 1}. ${c.title} — ${c.description}`),
      ].join('\n');
    case 'no_match': {
      const cta =
        locale === 'zh-CN'
          ? '点「建立 Crew」后，我可以从可用 Workers 为你起草私有 My Crew。'
          : locale === 'zh-TW'
            ? '點「建立 Crew」後，我可以從可用 Workers 為你起草私有 My Crew。'
            : 'Tap Build Crew when you want me to draft a private My Crew from runtime-ready workers.';
      return `${result.summary}\n\n${cta}`;
    }
    case 'crew_plan': {
      const n = result.steps.length;
      const stepHint =
        n > 0
          ? locale === 'zh-CN'
            ? `\n\n已排队 ${n} 位 Worker — 请检视后执行或编辑。`
            : locale === 'zh-TW'
              ? `\n\n已排隊 ${n} 位 Worker — 請檢視後執行或編輯。`
              : `\n\n${n} worker${n === 1 ? '' : 's'} queued — review, then Run or Edit.`
          : '';
      const lead =
        locale === 'zh-CN'
          ? `好的 — 这是你的 ${result.title}。`
          : locale === 'zh-TW'
            ? `好的 — 這是你的 ${result.title}。`
            : `Got it — here is your ${result.title}.`;
      return `${lead}${result.summary ? `\n\n${result.summary}` : ''}${stepHint}`;
    }
  }
}
