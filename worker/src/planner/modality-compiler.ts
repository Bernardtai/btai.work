import { inferCapabilityFamily, workerBudgetFor } from './capability-family';
import {
  buildDeterministicConvertCrewPlan,
  buildDeterministicI2iCrewPlan,
  buildDeterministicI2vCrewPlan,
  buildDeterministicPdfCrewPlanResult,
  buildDeterministicT2iCrewPlan,
  pickTextAuthor,
} from './deterministic-draft';
import { buildWriterStepContext } from './step-context';
import type { SessionBrief } from './session-brief';
import {
  briefIsDocx,
  briefToRequirementSummary,
  normalizeConfirmedBrief,
} from './session-brief';
import type { CrewDraftPlan, CrewDraftResult, PlannerWorkerContext } from './types';

export type SemanticSkeletonResult =
  | { kind: 'skeleton', plan: CrewDraftPlan }
  | { kind: 'free_draft' }
  | Extract<CrewDraftResult, { kind: 'capability_gap' }>;

/** Formats document_assembler can actually emit today (skill.document.assemble). */
const RUNTIME_READY_DOCUMENT_FORMATS = new Set([
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'document',
  '',
]);

/**
 * Compile non-exclusive semantic goals into an allowlisted modality topology.
 * Language is intentionally absent here: Turn has already interpreted meaning.
 */
export function compileSemanticSkeleton(
  rawBrief: SessionBrief,
  allowlist: PlannerWorkerContext[],
): SemanticSkeletonResult {
  const brief = normalizeConfirmedBrief(rawBrief);
  const summary = briefToRequirementSummary(brief);
  const wantsDocument = brief.goals.document;
  const wantsImage = brief.goals.image;
  const wantsVideo = brief.goals.video;
  const wantsText = brief.goals.text || wantsDocument;
  const documentFormat = (
    brief.constraints.format ??
    (brief.deliverables.includes('docx')
      ? 'docx'
      : brief.deliverables.includes('pdf')
        ? 'pdf'
        : brief.deliverable ?? '')
  )
    .trim()
    .toLowerCase();

  // Unsupported formats beyond assembler runtime — honest gap.
  if (wantsDocument && !RUNTIME_READY_DOCUMENT_FORMATS.has(documentFormat)) {
    return {
      kind: 'capability_gap',
      message:
        'The requested document format is not runtime-ready. PDF, DOCX, XLSX, and PPTX are available.',
      questions: ['Would PDF work instead?', '稍後再試（目標不變）'],
    };
  }

  if (wantsDocument) {
    const outputFormat =
      documentFormat === 'docx' || briefIsDocx(brief)
        ? 'docx'
        : documentFormat === 'xlsx'
          ? 'xlsx'
          : documentFormat === 'pptx'
            ? 'pptx'
            : 'pdf';
    const compiled = buildDeterministicPdfCrewPlanResult(summary, allowlist, {
      includeIllustrations: wantsImage && (outputFormat === 'pdf' || outputFormat === 'docx'),
      brief,
      outputFormat,
    });
    return compiled.ok
      ? { kind: 'skeleton', plan: compiled.plan }
      : {
          kind: 'capability_gap',
          message: compiled.message,
          ...(compiled.questions ? { questions: compiled.questions } : {}),
        };
  }

  if (wantsVideo && !wantsText && !wantsImage) {
    const plan = buildDeterministicI2vCrewPlan(summary, allowlist, { brief });
    return plan
      ? { kind: 'skeleton', plan }
      : {
          kind: 'capability_gap',
          message: 'No healthy runtime-ready video worker can cover this request.',
        };
  }

  // Image transform — crop/convert is a single local converter; restyle stays I2I editor.
  if (brief.goals.transform && wantsImage && !wantsDocument && !wantsVideo) {
    const family = inferCapabilityFamily(brief) ?? 'transform_still';
    const budget = workerBudgetFor(family, brief);
    if (budget.roles.length === 1 && budget.roles[0] === 'image_converter') {
      const plan = buildDeterministicConvertCrewPlan(summary, allowlist, { brief });
      return plan
        ? { kind: 'skeleton', plan }
        : {
            kind: 'capability_gap',
            message: 'No healthy runtime-ready image converter can cover this crop/convert request.',
          };
    }
    const plan = buildDeterministicI2iCrewPlan(summary, allowlist, { brief });
    return plan
      ? { kind: 'skeleton', plan }
      : {
          kind: 'capability_gap',
          message: 'No healthy runtime-ready image editor can cover this transform request.',
        };
  }

  if (wantsImage && !wantsText && !wantsVideo && !brief.goals.transform) {
    const plan = buildDeterministicT2iCrewPlan(summary, allowlist, { brief });
    return plan
      ? { kind: 'skeleton', plan }
      : {
          kind: 'capability_gap',
          message: 'No healthy runtime-ready generative designer can cover this request.',
        };
  }

  if (wantsText && !wantsImage && !wantsVideo) {
    const writer = pickTextAuthor(allowlist);
    if (!writer) {
      return {
        kind: 'capability_gap',
        message: 'No healthy runtime-ready writer can cover this request.',
      };
    }
    const context = buildWriterStepContext(brief);
    return {
      kind: 'skeleton',
      plan: {
        title: 'Writing crew',
        description: brief.content_topic ?? 'Text deliverable',
        steps: [
          {
            worker_ref: writer.worker_ref,
            role_label: writer.role_title,
            prompt: context.prompt,
            reads: ['user_input'],
            writes: ['step_1_output'],
            expected_input: 'text',
            expected_output: 'text',
          },
        ],
      },
    };
  }

  // Mixed text+image without a document and transform chains remain free-draft
  // cases. The server resolver still enforces worker allowlist and handoff.
  return { kind: 'free_draft' };
}

function looksEnrichedPrompt(prompt: string | null | undefined): boolean {
  if (!prompt) return false;
  return (
    prompt.includes('# btai-wi-v1') ||
    (prompt.includes('ACCEPTANCE:') &&
      prompt.includes('<USER_DATA>') &&
      /^STEP\s+\d+/m.test(prompt))
  );
}

/**
 * Keep compiler topology/prompts; allow the LLM to improve presentation only.
 * Never append an already-enriched WorkerInstruction (would recurse USER_DATA/STEP).
 */
export function mergeSemanticSkeleton(
  skeleton: CrewDraftPlan,
  llmPlan: CrewDraftPlan,
): CrewDraftPlan {
  const topologyMatches =
    skeleton.steps.length === llmPlan.steps.length &&
    skeleton.steps.every(
      (step, index) => step.worker_ref === llmPlan.steps[index]?.worker_ref,
    );
  const llmAlreadyEnriched = llmPlan.steps.some((s) => looksEnrichedPrompt(s.prompt));
  if (llmAlreadyEnriched) {
    // Title/description only — skeleton prompts stay brief-locked for a single finalize.
    return {
      title: llmPlan.title?.trim() || skeleton.title,
      description: llmPlan.description?.trim() || skeleton.description,
      steps: skeleton.steps.map((step) => ({ ...step })),
    };
  }
  return {
    title: llmPlan.title?.trim() || skeleton.title,
    description: llmPlan.description?.trim() || skeleton.description,
    steps: skeleton.steps.map((step, index) => {
      const llmPrompt = llmPlan.steps[index]?.prompt?.trim();
      if (!topologyMatches || !llmPrompt || looksEnrichedPrompt(step.prompt)) {
        return { ...step };
      }
      // Prefer LLM presentation text only when it is still a raw task string.
      return {
        ...step,
        prompt: llmPrompt.slice(0, 1800),
      };
    }),
  };
}
