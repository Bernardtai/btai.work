import {
  assertOwnedReadyAssets,
  AssetOwnershipError,
  inputArtifactsFromAssets,
  initialAvailableFromAssetIds,
  legacyScrapeAssetIdsFromText,
  mergeAssetIds,
  normalizeAssetIds,
  parseAssetIdsJson,
  serializeAssetIdsJson,
} from '../assets/ownership';
import {
  attachmentDegradedGrillQuestion,
  formatAttachmentBriefForUserMessage,
  ingestOwnedAttachments,
  type AttachmentBrief,
  type AttachmentIngestEnv,
} from '../attachments';
import { isChatDocumentMime } from '../assets/mime-allowlist';
import { createMyCrew, getMyCrew, updateMyCrew } from '../crews/service';
import type { MyCrew } from '../crews/types';
import { createQuote } from '../quotes/service';
import {
  applyBriefDefaults,
  applyChoiceToBrief,
  applyTypedSourceImageTransform,
  briefAssetStateFromMimes,
  briefToRequirementSummary,
  briefWantsIllustrations,
  compileSemanticSkeleton,
  createPlannerStub,
  finalizeCrewDraftPlan,
  formatBriefConfirmationRecommendation,
  formatPlannerReply,
  isBriefReadyToConfirm,
  isCrewConfirmText,
  listPlannerWorkerContext,
  listPublicCrews,
  localeFromUserText,
  mergeLockedSkeletonPrompts,
  mergeBrief,
  missingBriefFields,
  normalizeConfirmedBrief,
  parseSessionBrief,
  resolveDraftPlan,
  serializeSessionBrief,
  sessionBriefToIntentBrief,
} from '../planner';
import {
  decideDocumentProposalDraftBudget,
  deriveExplicitConfirmationActionFromTurn,
  elevateContractWithExplicitUserConfirmation,
  hashTaskContract,
  issueConfirmationReceipt,
  measureStructuredCompleteInputBytes,
  projectSessionBriefToContract,
  validateRequirementAuthorityBoundary,
} from '../planner/task-contract';
import {
  buildDraftCrewStructuredCompleteFields,
} from '../planner/draft-structured-input';
import { PlannerUnavailableError } from '../planner/openrouter-planner';
import { accelerateOfficialCrewFromIntent } from '../planner/official-crew-acceleration';
import {
  resolveOfficialCrewForIntent,
} from '../planner/official-crew-resolver';
import {
  buildMissingFieldGrill,
  normalizeClarificationGrill,
  validateGrillChoice,
  isServerOwnedGrillField,
} from '../planner/grill-clarify';
import type { BriefAssetState, SessionBrief } from '../planner/session-brief';
import { isFamilyPlaceholderTopic, lockGoalsFromText } from '../planner/lock-goals-from-text';
import { sanitizePlannerResultForConsumer } from '../planner/consumer-plan';
import type {
  CrewDraftResult,
  PlannerBriefField,
  PlannerResult,
  PlannerService,
} from '../planner/types';
import {
  classifyChangeScope,
  earliestRebuildStep,
  parseRunContext,
  type RunContextV1,
} from './run-context';
import { projectConsumerTaskContract } from './consumer-task-contract';
import type {
  BuildCrewFromChatInput,
  BuildCrewFromChatResult,
  ChatMessage,
  ChatMessageRole,
  ChatSessionDetail,
  ChatSessionStatus,
  ChatSessionSummary,
  CreateChatSessionInput,
  FlushChatMessagesInput,
  PostChatMessageInput,
  PostChatMessageResult,
  UpdateChatSessionInput,
} from './types';
import {
  expectedOutputFromExecutionSnapshot,
  resolveSessionOutputTypeFields,
} from './session-output-type';

/** Raised when B-draft cannot persist (clarification / capability gap). */
export class CrewDraftError extends Error {
  constructor(
    public code: 'NEED_CLARIFICATION' | 'CREW_DRAFT_UNAVAILABLE',
    message: string,
    public details: { questions?: string[]; draft_kind: CrewDraftResult['kind'] } = {
      draft_kind: 'capability_gap',
    },
  ) {
    super(message);
    this.name = 'CrewDraftError';
  }
}

type SessionRow = {
  id: string;
  owner_user_id: string;
  title: string;
  status: string;
  pinned: number;
  crew_ref: string | null;
  last_message_at: string | null;
  message_seq: number;
  created_at: string;
  updated_at: string;
  brief_json?: string | null;
  run_context_json?: string | null;
  rolling_summary?: string | null;
  asset_ids_json?: string | null;
};

type MessageRow = {
  id: string;
  session_id: string;
  owner_user_id: string;
  role: string;
  content: string;
  client_message_id: string | null;
  planner_result_json: string | null;
  seq: number;
  created_at: string;
  asset_ids_json?: string | null;
};

export class ChatValidationError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ChatValidationError';
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function parsePlannerResult(raw: string | null): PlannerResult | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PlannerResult;
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed.kind === 'need_clarification' ||
        parsed.kind === 'matches' ||
        parsed.kind === 'no_match' ||
        parsed.kind === 'crew_plan')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function crewToPlannerResult(crew: MyCrew): Extract<PlannerResult, { kind: 'crew_plan' }> {
  return sanitizePlannerResultForConsumer({
    kind: 'crew_plan',
    crew_id: crew.id,
    crew_slug: crew.slug,
    title: crew.title,
    summary: crew.description || `Private My Crew with ${crew.steps.length} workers.`,
    steps: crew.steps.map((step) => ({
      worker_ref: step.worker_ref,
      ...(step.role_label ? { role_label: step.role_label } : {}),
      ...(step.prompt ? { prompt: step.prompt } : {}),
      ...(step.reads?.length ? { reads: step.reads } : {}),
      ...(step.writes?.length ? { writes: step.writes } : {}),
    })),
    build_crew_cta: false,
  }) as Extract<PlannerResult, { kind: 'crew_plan' }>;
}

function clarificationFromDraft(
  draft: Extract<CrewDraftResult, { kind: 'need_clarification' }>,
): PlannerResult {
  const question = draft.question ?? draft.questions[0];
  return {
    kind: 'need_clarification',
    questions: question ? [question] : [],
    ...(question ? { question } : {}),
    ...(draft.recommendation ? { recommendation: draft.recommendation } : {}),
    ...(draft.options?.length ? { options: draft.options } : {}),
    build_crew_cta: false,
  };
}

type ResolvedDraftOk = Extract<ReturnType<typeof resolveDraftPlan>, { ok: true }>;

async function persistResolvedDraft(
  db: D1Database,
  ownerUserId: string,
  resolved: ResolvedDraftOk,
  existingCrewId?: string | null,
): Promise<MyCrew> {
  const steps = resolved.steps.map((step) => ({
    worker_ref: step.worker_ref,
    role_label: step.role_label,
    prompt: step.prompt,
    reads: step.reads,
    writes: step.writes,
    ...(() => {
      const config: Record<string, unknown> = {
        ...(step.config ?? {}),
      };
      if (step.expected_input) config.expected_input = step.expected_input;
      if (step.expected_output) config.expected_output = step.expected_output;
      return Object.keys(config).length ? { config } : {};
    })(),
  }));

  if (existingCrewId) {
    const updated = await updateMyCrew(db, ownerUserId, existingCrewId, {
      title: resolved.title,
      description: resolved.description,
      steps,
    });
    if (updated) return updated;
    // Fall through to create if the ref was deleted / not owned.
  }

  return createMyCrew(db, ownerUserId, {
    title: resolved.title,
    description: resolved.description,
    visibility: 'private',
    status: 'draft',
    steps,
  });
}

/**
 * Draft + persist private My Crew from confirmed brief.
 * Used by build-crew action and auto-build after Grill confirm.
 * When `existingCrewId` is set, PATCH that My Crew instead of creating a new one.
 * NEVER call until brief.confirmed === true (caller gate).
 */
async function draftAndPersistMyCrew(
  db: D1Database,
  ownerUserId: string,
  requirementSummary: string,
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
  planner: PlannerService,
  options: PostChatMessageOptions,
  existingCrewId?: string | null,
  brief?: SessionBrief | null,
  /** First-class session asset ids → IntentBrief + PlanVerifier seeds (not prompt text). */
  assetIds: string[] = [],
): Promise<{ ok: true; crew: MyCrew } | { ok: false; result: PlannerResult }> {
  const workerAllowlist = await listPlannerWorkerContext(db, {
    environment: options.environment,
    kv: options.kv,
    execution_region: options.execution_region,
    geo: options.geo,
  });

  const normalizedBrief = brief ? normalizeConfirmedBrief(brief) : null;
  const draftBrief =
    normalizedBrief?.confirmed && existingCrewId
      ? normalizeConfirmedBrief({
          ...normalizedBrief,
          content_topic:
            requirementSummary.trim().slice(0, 400) || normalizedBrief.content_topic,
        })
      : normalizedBrief;
  const pdfOpts = {
    includeIllustrations: draftBrief
      ? briefWantsIllustrations(draftBrief)
      : false,
    // Always pass normalized brief so sticky image goals stay cleared — including
    // same-session existingCrewId follow-ups. Requirement summary still drives
    // topic edits when patching an existing crew.
    brief: draftBrief?.confirmed
      ? draftBrief
      : null,
  };
  const summaryFromBrief =
    normalizedBrief?.confirmed && !existingCrewId
      ? briefToRequirementSummary(normalizedBrief)
      : requirementSummary;

  const semanticCompilation = draftBrief?.confirmed
    ? compileSemanticSkeleton(draftBrief, workerAllowlist)
    : { kind: 'free_draft' as const };
  const requiresSourceImage =
    semanticCompilation.kind === 'skeleton' &&
    semanticCompilation.plan.steps.some(
      (step) =>
        step.expected_input === 'image' &&
        (step.reads ?? []).includes('user_input'),
    );
  if (requiresSourceImage && assetIds.length === 0) {
    const locale = localeFromUserText(
      draftBrief?.content_topic || summaryFromBrief,
    );
    const question =
      locale === 'zh-CN'
        ? '请先上传一张要制作成短视频的图片。'
        : locale === 'zh-TW'
          ? '請先上傳一張要製作成短影片的圖片。'
          : 'Please upload the source image you want to animate.';
    const recommendation =
      locale === 'zh-CN'
        ? '支持 JPG、PNG 或 WebP；收到图片后我会继续安排 Crew。'
        : locale === 'zh-TW'
          ? '支援 JPG、PNG 或 WebP；收到圖片後我會繼續安排 Crew。'
          : 'JPG, PNG, or WebP works. I will continue arranging the Crew after it is attached.';
    return {
      ok: false,
      result: {
        kind: 'need_clarification',
        questions: [question],
        question,
        recommendation,
        build_crew_cta: false,
        ...(draftBrief ? { brief: draftBrief } : {}),
      },
    };
  }
  let draftResult: CrewDraftResult;
  if (semanticCompilation.kind === 'capability_gap') {
    draftResult = semanticCompilation;
  } else {
    const isDocumentProposal =
      Boolean(draftBrief?.goals.document) ||
      (draftBrief?.deliverables ?? []).some((d) =>
        /docx|pdf|xlsx|pptx|document/i.test(d),
      );
    const draftCrewInput = {
      requirementSummary: summaryFromBrief,
      history,
      workerAllowlist,
      ...(draftBrief?.confirmed ? { confirmedBrief: draftBrief } : {}),
      pdfDraftOptions: pdfOpts,
      ...(semanticCompilation.kind === 'skeleton'
        ? { semanticSkeleton: semanticCompilation.plan }
        : {}),
    };
    // Exact-equivalent meter of the OpenRouter StructuredComplete fields (same builder).
    const promptBytes = measureStructuredCompleteInputBytes(
      buildDraftCrewStructuredCompleteFields(draftCrewInput),
    );

    // Document or generate_still skeleton → 0 Crew-planning LLM (wallpaper T2I must not wait on OpenRouter).
    const stillOnly =
      Boolean(draftBrief?.goals.image) &&
      !draftBrief?.goals.video &&
      !draftBrief?.goals.document &&
      !draftBrief?.goals.transform;
    const motionOnly =
      Boolean(draftBrief?.goals.video) &&
      !draftBrief?.goals.document &&
      !draftBrief?.goals.text;
    if (
      semanticCompilation.kind === 'skeleton' &&
      (isDocumentProposal || stillOnly || motionOnly)
    ) {
      const decision = decideDocumentProposalDraftBudget({
        hasDeterministicSkeleton: true,
        promptBytes,
        plannedLlmCalls: 0,
      });
      if (decision.action === 'fail') {
        return {
          ok: false,
          result: {
            kind: 'need_clarification',
            question:
              'This document proposal exceeds the planner budget. Please shorten the brief or remove large attachments.',
            questions: [
              'This document proposal exceeds the planner budget. Please shorten the brief or remove large attachments.',
            ],
            recommendation: 'Compact the requirement and confirm again.',
            build_crew_cta: false,
            ...(draftBrief ? { brief: draftBrief } : {}),
          },
        };
      }
      const intent = sessionBriefToIntentBrief(draftBrief!, {
        goal: summaryFromBrief,
      });
      const finalized = finalizeCrewDraftPlan(
        { kind: 'crew_plan', ...semanticCompilation.plan },
        { allowlist: workerAllowlist, brief: intent },
      );
      draftResult = finalized.ok ? finalized.result : finalized.result;
    } else {
      const decision = isDocumentProposal
        ? decideDocumentProposalDraftBudget({
            hasDeterministicSkeleton: false,
            promptBytes,
            plannedLlmCalls: 1,
          })
        : null;
      if (decision?.action === 'fail') {
        return {
          ok: false,
          result: {
            kind: 'need_clarification',
            question:
              'Planner prompt budget exceeded. Please shorten the requirement or attachment excerpts.',
            questions: [
              'Planner prompt budget exceeded. Please shorten the requirement or attachment excerpts.',
            ],
            recommendation: 'Reduce attachment excerpts and retry.',
            build_crew_cta: false,
            ...(draftBrief ? { brief: draftBrief } : {}),
          },
        };
      }

      let llmDraft: CrewDraftResult;
      try {
        llmDraft = await planner.draftCrew({
          requirementSummary: summaryFromBrief,
          history,
          workerAllowlist,
          ...(draftBrief?.confirmed ? { confirmedBrief: draftBrief } : {}),
          pdfDraftOptions: pdfOpts,
          ...(semanticCompilation.kind === 'skeleton'
            ? { semanticSkeleton: semanticCompilation.plan }
            : {}),
        });
      } catch (error) {
        if (
          error instanceof PlannerUnavailableError ||
          (error instanceof Error &&
            (error as { code?: string }).code === 'PLANNER_UNAVAILABLE')
        ) {
          const en = localeFromUserText(summaryFromBrief) === 'en';
          return {
            ok: false,
            result: {
              kind: 'need_clarification',
              question: en
                ? 'The planner is temporarily unavailable. Retry this crew draft?'
                : '助理規劃暫時無法使用，要重試這份 Crew 草稿嗎？',
              questions: [
                en
                  ? 'The planner is temporarily unavailable. Retry this crew draft?'
                  : '助理規劃暫時無法使用，要重試這份 Crew 草稿嗎？',
              ],
              options: [
                { id: 'retry-later', label: en ? 'Retry later' : '稍後重試' },
              ],
              recommendation: en
                ? 'No topology was guessed and the existing crew is unchanged.'
                : '系統沒有猜測 Crew 拓撲，既有 Crew 保持不變。',
              build_crew_cta: false,
            },
          };
        }
        throw error;
      }
      draftResult =
        semanticCompilation.kind === 'skeleton' &&
        (llmDraft.kind === 'crew_plan' || llmDraft.kind === 'draft')
          ? {
              kind: 'crew_plan',
              plan: mergeLockedSkeletonPrompts(semanticCompilation.plan, llmDraft.plan),
            }
          : semanticCompilation.kind === 'skeleton'
            ? { kind: 'crew_plan', plan: semanticCompilation.plan }
            : llmDraft;
    }
  }

  // P0-3: every persist path must pass shared finalize (strict schema → enrich → verify).
  // Live adapters may already finalize; re-running is idempotent for valid plans.
  if (draftResult.kind === 'crew_plan' || draftResult.kind === 'draft') {
    if (!draftBrief?.confirmed) {
      return {
        ok: false,
        result: {
          kind: 'need_clarification',
          question: 'Confirm the brief before drafting a crew.',
          questions: ['Confirm the brief before drafting a crew.'],
          recommendation: 'Confirm when ready',
          options: [{ id: 'confirm', label: 'Ready — build crew' }],
          build_crew_cta: false,
        },
      };
    }
    const ownedArtifacts = assetIds.length
      ? await assertOwnedReadyAssets(db, ownerUserId, assetIds)
      : [];
    const inputArtifacts = inputArtifactsFromAssets(ownedArtifacts);
    const finalized = finalizeCrewDraftPlan(
      { kind: 'crew_plan', ...draftResult.plan },
      {
        allowlist: workerAllowlist,
        brief: sessionBriefToIntentBrief(draftBrief, {
          goal: summaryFromBrief,
          ...(inputArtifacts.length ? { input_artifacts: inputArtifacts } : {}),
        }),
        initialAvailable: initialAvailableFromAssetIds(assetIds),
      },
    );
    draftResult = finalized.ok ? finalized.result : finalized.result;
  }

  if (draftResult.kind === 'need_clarification') {
    return { ok: false, result: clarificationFromDraft(draftResult) };
  }

  if (draftResult.kind === 'capability_gap') {
    const qs = draftResult.questions ?? [];
    if (qs.length > 0) {
      // Format fallback (e.g. pptx): offer real deliverable switch — never map
      // "Would PDF work instead?" onto confirm_downgrade_no_images (that only clears images).
      const isFormatFallback =
        /not runtime-ready|PDF is currently available/i.test(draftResult.message) ||
        /Would PDF work instead/i.test(qs[0] ?? '');
      if (isFormatFallback) {
        return {
          ok: false,
          result: {
            kind: 'need_clarification',
            questions: [qs[0]!],
            question: qs[0],
            recommendation: draftResult.message,
            options: [
              { id: 'pdf', label: qs[0] ?? 'Would PDF work instead?' },
              {
                id: 'ack_capability_gap',
                label: qs[1] ?? '稍後再試（目標不變）',
              },
            ],
            brief_field: 'deliverable',
            build_crew_cta: false,
          },
        };
      }
      // P1-5: never map gap options to text-only (would silently clear image goals).
      // Neutral ack keeps goals; downgrade requires explicit confirm_downgrade_no_images.
      return {
        ok: false,
        result: {
          kind: 'need_clarification',
          questions: [qs[0]!],
          question: qs[0],
          recommendation: draftResult.message,
          options: [
            { id: 'ack_capability_gap', label: qs[1] ?? '稍後再試（目標不變）' },
            {
              id: 'confirm_downgrade_no_images',
              label: qs[0] ?? '確認降級：不要插圖',
            },
            ...(qs[2] ? [{ id: 'markdown', label: qs[2] }] : []),
          ],
          brief_field: 'style_media',
          build_crew_cta: false,
        },
      };
    }
    return {
      ok: false,
      result: {
        kind: 'need_clarification',
        question: draftResult.message,
        questions: [draftResult.message],
        recommendation: 'Adjust the brief or try a different deliverable.',
        build_crew_cta: false,
      },
    };
  }

  const resolved = resolveDraftPlan(draftResult.plan, workerAllowlist);
  if (!resolved.ok) {
    const gap = resolved.result;
    if (gap.kind === 'need_clarification') {
      return { ok: false, result: clarificationFromDraft(gap) };
    }
    const summary =
      gap.kind === 'capability_gap' ? gap.message : 'Cannot draft this crew yet.';
    return {
      ok: false,
      result: {
        kind: 'need_clarification',
        question: summary,
        questions: [summary],
        recommendation: 'Adjust the brief or try a different deliverable.',
        build_crew_cta: false,
      },
    };
  }

  return {
    ok: true,
    crew: await persistResolvedDraft(db, ownerUserId, resolved, existingCrewId),
  };
}

/** Official match / ready-to-build turns → draft My Crew only when brief.confirmed.
 * When `existingCrewId` is set, follow-up chat PATCHes that My Crew (iterate) — never auto-run. */
async function resolveAssistantPlannerOutcome(
  db: D1Database,
  ownerUserId: string,
  turnResult: PlannerResult | null,
  requirementSummary: string,
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
  planner: PlannerService,
  options: PostChatMessageOptions,
  latestUserText: string,
  existingCrewId: string | null | undefined,
  brief: SessionBrief,
  plannerUnavailable = false,
  assetIds: string[] = [],
  assets: BriefAssetState = { ready_image: false, ready_video: false, ready_document: false },
  workerAllowlist: Awaited<ReturnType<typeof listPlannerWorkerContext>> = [],
  localeOpts?: { localeTexts?: string[]; localeFallback?: 'zh-TW' | 'zh-CN' | 'en' },
): Promise<{ plannerResult: PlannerResult; crew?: MyCrew; brief: SessionBrief }> {
  // Session already has a My Crew → treat message as edit intent (PATCH prompts/steps).
  // Do not create a second crew and never trigger Quote/Task from chat.
  if (existingCrewId) {
    const owned = await getMyCrew(db, ownerUserId, existingCrewId);
    if (owned) {
      const editBrief = brief.confirmed
        ? brief
        : applyBriefDefaults({ ...brief, confirmed: true });
      if (plannerUnavailable) {
        return {
          plannerResult: plannerUnavailablePlannerResult(latestUserText, true),
          brief: editBrief,
        };
      }
      const drafted = await draftAndPersistMyCrew(
        db,
        ownerUserId,
        requirementSummary,
        history,
        planner,
        options,
        existingCrewId,
        editBrief,
        assetIds,
      );
      if (!drafted.ok) {
        return { plannerResult: drafted.result, brief: editBrief };
      }
      return {
        plannerResult: crewToPlannerResult(drafted.crew),
        crew: drafted.crew,
        brief: editBrief,
      };
    }
  }

  // New crew: message path never auto-drafts — only build-crew CTA when slots are full.
  if (!isBriefReadyToConfirm(brief, assets)) {
    const missing = missingBriefFields(brief, assets)[0];
    // Prefer Turn grill ONLY when it targets the next missing field and carries brief patch.
    if (
      turnResult?.kind === 'need_clarification' &&
      turnResult.brief_field === missing &&
      turnResult.brief
    ) {
      const normalized =
        normalizeClarificationGrill(turnResult, brief, localeOpts) ??
        grillForMissingField(brief, latestUserText, assets, localeOpts);
      return { plannerResult: normalized, brief };
    }
    return { plannerResult: grillForMissingField(brief, latestUserText, assets, localeOpts), brief };
  }

  if (plannerUnavailable) {
    // Slots are already full — Build Crew CTA is server-owned and does not need the turn model.
    return { plannerResult: readyToBuildPlannerResult(brief, latestUserText), brief };
  }

  if (workerAllowlist.length) {
    const compiled = compileSemanticSkeleton(normalizeConfirmedBrief(brief), workerAllowlist);
    if (compiled.kind === 'capability_gap' || compiled.kind === 'free_draft') {
      if (compiled.kind === 'free_draft') {
        return {
          plannerResult: grillForMissingField(
            { ...brief, deliverable: null, deliverables: [] },
            latestUserText,
            assets,
            localeOpts,
          ),
          brief,
        };
      }
      return {
        plannerResult: {
          kind: 'need_clarification',
          question: compiled.message,
          questions: compiled.questions?.length ? compiled.questions : [compiled.message],
          recommendation: compiled.message,
          options: [
            { id: 'ack_capability_gap', label: '稍後再試（目標不變）' },
            { id: 'keep_goals', label: '維持原目標' },
          ],
          brief_field: 'deliverable',
          build_crew_cta: false,
          brief: { ...brief, confirmed: false },
        },
        brief,
      };
    }
  }

  return { plannerResult: readyToBuildPlannerResult(brief, latestUserText), brief };
}

function rowToSummary(
  row: SessionRow,
  messageCount = 0,
  enrich?: {
    taskExpectedOutput?: string | null;
    crewSteps?: Array<{
      step_order?: number;
      writes?: string[];
      config?: Record<string, unknown> | null;
    }> | null;
  },
): ChatSessionSummary {
  const status: ChatSessionStatus = row.status === 'archived' ? 'archived' : 'active';
  const brief = parseSessionBrief(row.brief_json);
  const runContext = parseRunContext(row.run_context_json);
  const {
    task_contract_lite: _privateTaskContract,
    confirmation_receipt: _privateConfirmationReceipt,
    ...consumerRunContext
  } = runContext;
  const asset_ids = parseAssetIdsJson(row.asset_ids_json);
  const outputFields = resolveSessionOutputTypeFields({
    runContext,
    brief,
    taskExpectedOutput: enrich?.taskExpectedOutput ?? null,
    crewSteps: enrich?.crewSteps ?? null,
  });
  return {
    id: row.id,
    title: row.title,
    status,
    pinned: row.pinned === 1,
    crew_ref: row.crew_ref,
    last_message_at: row.last_message_at,
    message_count: messageCount,
    created_at: row.created_at,
    updated_at: row.updated_at,
    brief,
    run_context:
      runContext.checkpoints.length ||
      runContext.latest_failure ||
      runContext.last_task_id ||
      runContext.last_quote_id
        ? consumerRunContext
        : null,
    rolling_summary: row.rolling_summary ?? null,
    ...(asset_ids.length ? { asset_ids } : {}),
    output_mime_type: outputFields.output_mime_type,
    expected_output_type: outputFields.expected_output_type,
  };
}

async function batchCrewStepsById(
  db: D1Database,
  ownerUserId: string,
  crewIds: string[],
): Promise<Map<string, Array<{ step_order?: number; writes?: string[]; config?: Record<string, unknown> | null }>>> {
  const map = new Map<
    string,
    Array<{ step_order?: number; writes?: string[]; config?: Record<string, unknown> | null }>
  >();
  const unique = [...new Set(crewIds.filter(Boolean))];
  if (!unique.length) return map;

  // Chunk IN clauses to stay within D1 bind limits.
  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(', ');
    const result = await db
      .prepare(
        `SELECT id, steps_json FROM crews
         WHERE owner_user_id = ? AND id IN (${placeholders})`,
      )
      .bind(ownerUserId, ...chunk)
      .all<{ id: string; steps_json: string | null }>();

    for (const row of result.results ?? []) {
      try {
        const parsed = JSON.parse(row.steps_json || '[]') as unknown;
        if (!Array.isArray(parsed)) continue;
        map.set(
          row.id,
          parsed.map((step) => {
            const s = step as Record<string, unknown>;
            return {
              step_order: typeof s.step_order === 'number' ? s.step_order : undefined,
              writes: Array.isArray(s.writes) ? (s.writes as string[]) : undefined,
              config:
                s.config && typeof s.config === 'object' && !Array.isArray(s.config)
                  ? (s.config as Record<string, unknown>)
                  : null,
            };
          }),
        );
      } catch {
        // ignore corrupt steps_json
      }
    }
  }
  return map;
}

async function batchTaskExpectedById(
  db: D1Database,
  ownerUserId: string,
  taskIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(taskIds.filter(Boolean))];
  if (!unique.length) return map;

  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(', ');
    const result = await db
      .prepare(
        `SELECT t.id AS task_id, q.route_snapshot_json AS route_snapshot_json
         FROM tasks t
         LEFT JOIN quotes q ON q.id = t.quote_id
         WHERE t.user_id = ? AND t.id IN (${placeholders})`,
      )
      .bind(ownerUserId, ...chunk)
      .all<{ task_id: string; route_snapshot_json: string | null }>();

    for (const row of result.results ?? []) {
      if (!row.route_snapshot_json) continue;
      try {
        const snapshot = JSON.parse(row.route_snapshot_json) as unknown;
        const expected = expectedOutputFromExecutionSnapshot(snapshot);
        if (expected) map.set(row.task_id, expected);
      } catch {
        // ignore
      }
    }
  }
  return map;
}

function briefFromTurn(turnResult: PlannerResult): Partial<SessionBrief> | null {
  if (turnResult.kind === 'need_clarification' || turnResult.kind === 'no_match') {
    return turnResult.brief ?? null;
  }
  return null;
}

function grillForMissingField(
  brief: SessionBrief,
  userText: string,
  assets?: BriefAssetState,
  opts?: { localeTexts?: string[]; localeFallback?: 'zh-TW' | 'zh-CN' | 'en' },
): PlannerResult {
  return buildMissingFieldGrill(brief, userText, assets, opts);
}

/** Ready-to-build: sanitized summary + server-derived build-crew CTA (no message-path draft). */
function readyToBuildPlannerResult(brief: SessionBrief, userText: string): PlannerResult {
  const locale = localeFromUserText(userText || brief.content_topic || '');
  const summary = formatBriefConfirmationRecommendation(brief, locale);
  return {
    kind: 'no_match',
    summary,
    build_crew_cta: true,
    brief: { ...applyBriefDefaults(brief), confirmed: false },
  };
}

/** Planner/provider down — never masquerade as ready_to_build (invariant: no build_crew_cta). */
function plannerUnavailablePlannerResult(
  userText: string,
  existingCrew: boolean,
): PlannerResult {
  const locale = localeFromUserText(userText || '');
  const question =
    locale === 'en'
      ? existingCrew
        ? 'The assistant planner is temporarily unavailable. Your previous crew is unchanged — try again shortly.'
        : 'The assistant planner is temporarily unavailable. I cannot draft a crew right now — try again shortly.'
      : existingCrew
        ? '助理規劃暫時無法使用。既有 My Crew 未變更，請稍後再試。'
        : locale === 'zh-CN'
          ? '助理规划暂时无法使用，目前无法起草 Crew，请稍后再试。'
          : '助理規劃暫時無法使用，目前無法起草 Crew，請稍後再試。';
  const recommendation =
    locale === 'en'
      ? 'Wait a moment and try again'
      : locale === 'zh-CN'
        ? '请稍后再试'
        : '請稍後再試';
  return {
    kind: 'need_clarification',
    question,
    questions: [question],
    recommendation,
    build_crew_cta: false,
  };
}

function rowToMessage(row: MessageRow): ChatMessage {
  const asset_ids = parseAssetIdsJson(row.asset_ids_json);
  const rawPlanner = parsePlannerResult(row.planner_result_json);
  return {
    id: row.id,
    session_id: row.session_id,
    role: row.role as ChatMessageRole,
    content: row.content,
    client_message_id: row.client_message_id,
    planner_result: rawPlanner ? sanitizePlannerResultForConsumer(rawPlanner) : null,
    seq: row.seq,
    created_at: row.created_at,
    ...(asset_ids.length ? { asset_ids } : {}),
  };
}

async function countMessages(db: D1Database, sessionId: string): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM chat_messages WHERE session_id = ?`)
    .bind(sessionId)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

async function getSessionRow(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
): Promise<SessionRow | null> {
  return db
    .prepare(
      `SELECT id, owner_user_id, title, status, pinned, crew_ref, last_message_at,
              message_seq, created_at, updated_at, brief_json, run_context_json, rolling_summary,
              asset_ids_json
       FROM chat_sessions
       WHERE id = ? AND owner_user_id = ?
       LIMIT 1`,
    )
    .bind(sessionId, ownerUserId)
    .first<SessionRow>();
}

async function listMessagesSince(
  db: D1Database,
  sessionId: string,
  sinceSeq = 0,
): Promise<ChatMessage[]> {
  const result = await db
    .prepare(
      `SELECT id, session_id, owner_user_id, role, content, client_message_id,
              planner_result_json, seq, created_at, asset_ids_json
       FROM chat_messages
       WHERE session_id = ? AND seq > ?
       ORDER BY seq ASC`,
    )
    .bind(sessionId, sinceSeq)
    .all<MessageRow>();

  return (result.results ?? []).map(rowToMessage);
}

export async function listChatSessions(
  db: D1Database,
  ownerUserId: string,
): Promise<ChatSessionSummary[]> {
  const result = await db
    .prepare(
      `SELECT s.id, s.owner_user_id, s.title, s.status, s.pinned, s.crew_ref,
              s.last_message_at, s.message_seq, s.created_at, s.updated_at, s.brief_json,
              s.run_context_json, s.rolling_summary, s.asset_ids_json,
              (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS message_count
       FROM chat_sessions s
       WHERE s.owner_user_id = ?
       ORDER BY s.pinned DESC, s.updated_at DESC`,
    )
    .bind(ownerUserId)
    .all<SessionRow & { message_count: number }>();

  const rows = result.results ?? [];
  const crewIds: string[] = [];
  const taskIds: string[] = [];
  for (const row of rows) {
    if (row.crew_ref) crewIds.push(row.crew_ref);
    const runContext = parseRunContext(row.run_context_json);
    if (runContext.last_task_id) taskIds.push(runContext.last_task_id);
  }

  const [crewStepsById, taskExpectedById] = await Promise.all([
    batchCrewStepsById(db, ownerUserId, crewIds),
    batchTaskExpectedById(db, ownerUserId, taskIds),
  ]);

  return rows.map((row) => {
    const runContext = parseRunContext(row.run_context_json);
    return rowToSummary(row, Number(row.message_count ?? 0), {
      taskExpectedOutput: runContext.last_task_id
        ? taskExpectedById.get(runContext.last_task_id) ?? null
        : null,
      crewSteps: row.crew_ref ? crewStepsById.get(row.crew_ref) ?? null : null,
    });
  });
}

export async function getChatSessionDetail(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
  sinceSeq = 0,
): Promise<ChatSessionDetail | null> {
  const row = await getSessionRow(db, ownerUserId, sessionId);
  if (!row) return null;

  const messages = await listMessagesSince(db, sessionId, sinceSeq);
  const messageCount = sinceSeq > 0 ? await countMessages(db, sessionId) : messages.length;
  const cursorSeq =
    messages.length > 0
      ? messages[messages.length - 1]!.seq
      : sinceSeq > 0
        ? sinceSeq
        : row.message_seq;

  const runContext = parseRunContext(row.run_context_json);
  const taskContract = await projectConsumerTaskContract(
    runContext.task_contract_lite,
    runContext.confirmation_receipt,
  );
  const [crewStepsById, taskExpectedById] = await Promise.all([
    batchCrewStepsById(db, ownerUserId, row.crew_ref ? [row.crew_ref] : []),
    batchTaskExpectedById(
      db,
      ownerUserId,
      runContext.last_task_id ? [runContext.last_task_id] : [],
    ),
  ]);

  return {
    ...rowToSummary(row, messageCount, {
      taskExpectedOutput: runContext.last_task_id
        ? taskExpectedById.get(runContext.last_task_id) ?? null
        : null,
      crewSteps: row.crew_ref ? crewStepsById.get(row.crew_ref) ?? null : null,
    }),
    messages,
    cursor_seq: cursorSeq,
    task_contract: taskContract,
  };
}

export async function createChatSession(
  db: D1Database,
  ownerUserId: string,
  input: CreateChatSessionInput,
  planner: PlannerService = createPlannerStub(),
  options: PostChatMessageOptions = {},
): Promise<ChatSessionDetail> {
  const id = `chat_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const ts = nowIso();
  const title = (input.title ?? '').trim() || 'New chat';
  const crewRef = input.crew_ref?.trim() || null;

  await db
    .prepare(
      `INSERT INTO chat_sessions (
         id, owner_user_id, title, status, pinned, crew_ref,
         last_message_at, message_seq, created_at, updated_at, brief_json, asset_ids_json
       ) VALUES (?, ?, ?, 'active', 0, ?, NULL, 0, ?, ?, NULL, ?)`,
    )
    .bind(
      id,
      ownerUserId,
      title,
      crewRef,
      ts,
      ts,
      serializeAssetIdsJson(
        input.asset_ids?.length ? normalizeAssetIds(input.asset_ids) : [],
      ),
    )
    .run();

  // Validate ownership early when creating with assets (before first message).
  if (input.asset_ids?.length) {
    try {
      await assertOwnedReadyAssets(db, ownerUserId, input.asset_ids);
    } catch (error) {
      await db.prepare(`DELETE FROM chat_sessions WHERE id = ?`).bind(id).run();
      if (error instanceof AssetOwnershipError) {
        throw new ChatValidationError(error.code, error.message);
      }
      throw error;
    }
  }

  const initial = input.message?.trim();
  if (initial) {
    await postChatMessage(
      db,
      ownerUserId,
      id,
      {
        content: initial,
        client_message_id: input.client_message_id,
        ...(input.asset_ids?.length ? { asset_ids: input.asset_ids } : {}),
      },
      planner,
      options,
    );
  }

  const detail = await getChatSessionDetail(db, ownerUserId, id);
  if (!detail) throw new Error('CHAT_CREATE_FAILED');
  return detail;
}

export async function updateChatSession(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
  input: UpdateChatSessionInput,
): Promise<ChatSessionSummary | null> {
  const existing = await getSessionRow(db, ownerUserId, sessionId);
  if (!existing) return null;

  const title =
    input.title !== undefined ? input.title.trim() : existing.title;
  if (!title) {
    throw new ChatValidationError('VALIDATION_ERROR', 'title is required.');
  }

  let status: ChatSessionStatus =
    existing.status === 'archived' ? 'archived' : 'active';
  if (input.status !== undefined) {
    if (input.status !== 'active' && input.status !== 'archived') {
      throw new ChatValidationError('VALIDATION_ERROR', 'status must be active or archived.');
    }
    status = input.status;
  }

  const pinned =
    input.pinned !== undefined ? (input.pinned ? 1 : 0) : existing.pinned;
  const crewRef =
    input.crew_ref !== undefined
      ? input.crew_ref?.trim() || null
      : existing.crew_ref;
  const ts = nowIso();

  let assetIdsJson = existing.asset_ids_json ?? null;
  if (input.asset_ids !== undefined) {
    try {
      const ids = normalizeAssetIds(input.asset_ids);
      if (ids.length) await assertOwnedReadyAssets(db, ownerUserId, ids);
      assetIdsJson = serializeAssetIdsJson(ids);
    } catch (error) {
      if (error instanceof AssetOwnershipError) {
        throw new ChatValidationError(error.code, error.message);
      }
      throw error;
    }
  }

  await db
    .prepare(
      `UPDATE chat_sessions
       SET title = ?, status = ?, pinned = ?, crew_ref = ?, updated_at = ?, asset_ids_json = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
    .bind(title, status, pinned, crewRef, ts, assetIdsJson, sessionId, ownerUserId)
    .run();

  const row = await getSessionRow(db, ownerUserId, sessionId);
  if (!row) return null;
  return rowToSummary(row, await countMessages(db, sessionId));
}

export async function deleteChatSession(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
): Promise<boolean> {
  const existing = await getSessionRow(db, ownerUserId, sessionId);
  if (!existing) return false;

  await db
    .prepare(`DELETE FROM chat_messages WHERE session_id = ? AND owner_user_id = ?`)
    .bind(sessionId, ownerUserId)
    .run();
  await db
    .prepare(`DELETE FROM chat_sessions WHERE id = ? AND owner_user_id = ?`)
    .bind(sessionId, ownerUserId)
    .run();
  return true;
}

async function findByClientMessageId(
  db: D1Database,
  sessionId: string,
  clientMessageId: string,
): Promise<MessageRow | null> {
  return db
    .prepare(
      `SELECT id, session_id, owner_user_id, role, content, client_message_id,
              planner_result_json, seq, created_at, asset_ids_json
       FROM chat_messages
       WHERE session_id = ? AND client_message_id = ?
       LIMIT 1`,
    )
    .bind(sessionId, clientMessageId)
    .first<MessageRow>();
}

async function findAssistantAfterSeq(
  db: D1Database,
  sessionId: string,
  afterSeq: number,
): Promise<MessageRow | null> {
  return db
    .prepare(
      `SELECT id, session_id, owner_user_id, role, content, client_message_id,
              planner_result_json, seq, created_at, asset_ids_json
       FROM chat_messages
       WHERE session_id = ? AND role = 'assistant' AND seq > ?
       ORDER BY seq ASC
       LIMIT 1`,
    )
    .bind(sessionId, afterSeq)
    .first<MessageRow>();
}

export type PostChatMessageOptions = {
  environment?: string;
  /** Optional KV for provider health / circuit filter on planning allowlist. */
  kv?: KVNamespace | null;
  execution_region?: string;
  /** Geo policy (CF country → asia_primary when unknown). */
  geo?: import('../geo').GeoPolicyContext | null;
  /** R2 + optional AI for attachment ingest (refs only into planner). */
  attachmentEnv?: AttachmentIngestEnv;
  /** Hard-mux Quote dependency probe (production Env bindings). */
  videoProcessEnv?: import('../media/video-process-runtime').VideoProcessEnv | null;
};

/**
 * Post a user message and run Planner turn (platform-billed; no wallet / ledger).
 * Idempotent when `client_message_id` already exists (returns existing turn).
 */
export async function postChatMessage(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
  input: PostChatMessageInput,
  planner: PlannerService = createPlannerStub(),
  options: PostChatMessageOptions = {},
): Promise<PostChatMessageResult | null> {
  const session = await getSessionRow(db, ownerUserId, sessionId);
  if (!session) return null;

  const content = input.content?.trim();
  if (!content) {
    throw new ChatValidationError('VALIDATION_ERROR', 'content is required.');
  }

  let resumeUser: MessageRow | null = null;
  if (input.client_message_id) {
    const existingUser = await findByClientMessageId(db, sessionId, input.client_message_id);
    if (existingUser) {
      const assistant =
        (await findAssistantAfterSeq(db, sessionId, existingUser.seq)) ?? null;
      if (assistant) {
        return {
          session: rowToSummary(session, await countMessages(db, sessionId)),
          user_message: rowToMessage(existingUser),
          assistant_message: rowToMessage(assistant),
          planner_result:
            parsePlannerResult(assistant.planner_result_json) ?? {
              kind: 'need_clarification',
              questions: [],
              build_crew_cta: false,
            },
        };
      }
      // Flush / interrupted planner left a user row with no assistant — resume
      // the turn instead of inserting a duplicate user message (UNIQUE client_message_id).
      resumeUser = existingUser;
    }
  }

  const historyRows = await listMessagesSince(db, sessionId, 0);
  const historySource = resumeUser
    ? historyRows.filter((row) => row.id !== resumeUser.id)
    : historyRows;
  const history = historySource.map((m) => ({
    role: m.role as 'user' | 'assistant' | 'system',
    content: m.content,
  }));

  // Resolve pending brief_field from last assistant clarification (for choice_id).
  const lastAssistant = [...historyRows].reverse().find((m) => m.role === 'assistant');
  const lastClarification =
    lastAssistant?.planner_result?.kind === 'need_clarification'
      ? lastAssistant.planner_result
      : null;
  const pendingField: PlannerBriefField | null = lastClarification?.brief_field ?? null;
  const pendingOptions = lastClarification?.options ?? [];

  let brief = parseSessionBrief(session.brief_json);
  const priorRunContext = parseRunContext(session.run_context_json);
  const changeScope = classifyChangeScope(content);
  const rebuildFrom =
    priorRunContext.checkpoints.length > 0
      ? earliestRebuildStep(changeScope, priorRunContext.checkpoints)
      : null;

  // First-class asset_ids (message + session). Legacy `asset:` scrape is dual-read only
  // when typed lists are empty (old clients / historical messages).
  let messageAssetIds: string[] = [];
  let sessionAssetIds = parseAssetIdsJson(session.asset_ids_json);
  let ownedSessionAssets: Awaited<ReturnType<typeof assertOwnedReadyAssets>> = [];
  try {
    messageAssetIds = normalizeAssetIds(input.asset_ids);
    const typedEmpty = messageAssetIds.length === 0 && sessionAssetIds.length === 0;
    const legacy = typedEmpty ? legacyScrapeAssetIdsFromText(content) : [];
    const merged = mergeAssetIds(sessionAssetIds, messageAssetIds, legacy);
    if (merged.length) {
      ownedSessionAssets = await assertOwnedReadyAssets(db, ownerUserId, merged);
    }
    sessionAssetIds = merged;
    messageAssetIds = mergeAssetIds(messageAssetIds, legacy);
  } catch (error) {
    if (error instanceof AssetOwnershipError) {
      throw new ChatValidationError(error.code, error.message);
    }
    throw error;
  }

  // UI choice must send choice_id (label alone is not enough for brief mutation).
  let validatedConfirmChoiceId: string | null = null;
  if (input.choice_id?.trim()) {
    const choiceId = input.choice_id.trim();
    const validated = validateGrillChoice({
      pendingField,
      pendingOptions,
      choiceId,
      brief,
    });
    if (!validated.ok) {
      throw new ChatValidationError(validated.code, validated.message);
    }
    const applied = applyChoiceToBrief(
      brief,
      pendingField,
      choiceId,
      input.choice_label ?? content,
    );
    if (!applied) {
      throw new ChatValidationError(
        'INVALID_CHOICE',
        'That choice cannot be applied to the current question. Please pick another option.',
      );
    }
    brief = applied;
    if (
      pendingField === 'confirm' &&
      ['confirm', 'ready', 'yes'].includes(choiceId.toLowerCase())
    ) {
      validatedConfirmChoiceId = choiceId.toLowerCase();
    }
  } else {
    // Real topic only — family-token sentences (研究+PDF / 16:9 jpg) stay unfilled.
    if (
      !brief.content_topic?.trim() &&
      content.trim().length >= 12 &&
      !isCrewConfirmText(content) &&
      !isFamilyPlaceholderTopic(content)
    ) {
      brief = mergeBrief(brief, { content_topic: content.trim().slice(0, 400) });
    }
  }

  const earlyAssets = briefAssetStateFromMimes(ownedSessionAssets.map((a) => a.mime_type));
  brief = lockGoalsFromText(brief, content, earlyAssets);

  const [publicCrewIndex, workerContext, profileLocaleRow] = await Promise.all([
    listPublicCrews(db, ownerUserId, { environment: options.environment }),
    listPlannerWorkerContext(db, {
      environment: options.environment,
      kv: options.kv,
      execution_region: options.execution_region,
      geo: options.geo,
    }),
    db
      .prepare(`SELECT locale FROM studio_profiles WHERE user_id = ?`)
      .bind(ownerUserId)
      .first<{ locale: string | null }>()
      .catch(() => null),
  ]);
  const localeFallback =
    profileLocaleRow?.locale === 'zh-TW' ||
    profileLocaleRow?.locale === 'zh-CN' ||
    profileLocaleRow?.locale === 'en'
      ? profileLocaleRow.locale
      : undefined;
  const localeTexts = [
    ...history.filter((m) => m.role === 'user').map((m) => m.content),
    content,
  ];
  const localeOpts = { localeTexts, localeFallback };

  // Ingest document/text attachments → compact untrusted brief for planner (user role only).
  let attachmentBrief: AttachmentBrief | null = null;
  const needsIngest = ownedSessionAssets.some(
    (a) => isChatDocumentMime(a.mime_type) || a.mime_type.startsWith('text/'),
  );
  if (needsIngest) {
    const ingestEnv: AttachmentIngestEnv = {
      ...(options.attachmentEnv ?? {}),
      KV: options.attachmentEnv?.KV ?? options.kv ?? undefined,
    };
    const ingested = await ingestOwnedAttachments({
      db,
      ownerUserId,
      owned: ownedSessionAssets,
      env: ingestEnv,
    });
    attachmentBrief = ingested.brief;
  }
  const attachmentBriefText = attachmentBrief
    ? formatAttachmentBriefForUserMessage(attachmentBrief)
    : undefined;
  const grillAssets = briefAssetStateFromMimes(ownedSessionAssets.map((a) => a.mime_type));

  let turnResult: PlannerResult | null = null;
  let plannerUnavailable = false;
  const nextField = missingBriefFields(brief, grillAssets)[0] ?? null;
  // Skip GLM only after a structured Grill choice. A first free-form utterance
  // must reach the planner so a complete brief can land on confirm.
  if (
    !isBriefReadyToConfirm(brief, grillAssets) &&
    isServerOwnedGrillField(nextField) &&
    Boolean(input.choice_id?.trim())
  ) {
    turnResult = buildMissingFieldGrill(brief, content, grillAssets, localeOpts);
  } else {
    try {
      turnResult = await planner.runTurn({
        userText: content,
        history,
        publicCrewIndex,
        workerContext,
        sessionBrief: brief,
        nextBriefField: nextField ?? 'deliverable',
        ...(attachmentBriefText ? { attachmentBriefText } : {}),
      });
    } catch (error) {
      if (error instanceof PlannerUnavailableError || error instanceof Error && (error as { code?: string }).code === 'PLANNER_UNAVAILABLE') {
        plannerUnavailable = true;
        turnResult = null;
      } else {
        throw error;
      }
    }
  }

  // Honest Grill when attachments are degraded and planner did not already clarify about them.
  if (attachmentBrief?.degraded_notice) {
    const q = attachmentDegradedGrillQuestion(attachmentBrief);
    if (q) {
      const alreadyAskingDegraded =
        turnResult?.kind === 'need_clarification' &&
        (turnResult.question === q || turnResult.questions.includes(q));
      if (!alreadyAskingDegraded) {
        turnResult = {
          kind: 'need_clarification',
          question: q,
          questions: [q],
          recommendation: 'Share a born-digital PDF/DOCX/XLSX or paste the key text',
          options: [
            { id: 'paste_text', label: 'I will paste the key text' },
            { id: 'retry_upload', label: 'I will upload another file' },
            { id: 'continue_anyway', label: 'Continue without full document read' },
          ],
          brief_field: 'content_topic',
          build_crew_cta: false,
          confidence: 0.4,
          brief,
        };
      }
    }
  }

  // Precedence: choice/user topic patch first, then LLM brief patch.
  // confidence < 0.65 → force Grill (discard modality patch; keep topic if empty).
  const turnConfidence =
    turnResult?.kind === 'need_clarification' || turnResult?.kind === 'no_match'
      ? turnResult.confidence
      : undefined;
  const turnBrief =
    turnResult && (turnConfidence === undefined || turnConfidence >= 0.65)
      ? briefFromTurn(turnResult)
      : null;
  if (turnBrief) {
    // Never treat planner turnBrief.confirmed as user authority.
    const {
      confirmed: _plannerConfirmed,
      source_refused: _plannerRefused,
      ...turnBriefSansConfirm
    } = turnBrief;
    void _plannerConfirmed;
    void _plannerRefused;
    brief = mergeBrief(brief, turnBriefSansConfirm);
    brief = lockGoalsFromText(brief, content, grillAssets);
  } else if (
    turnResult?.kind === 'need_clarification' ||
    (typeof turnConfidence === 'number' && turnConfidence < 0.65)
  ) {
    // P1-11: low confidence must Grill — do not apply uncertain modality patches.
    if (turnResult?.kind === 'no_match' && typeof turnConfidence === 'number' && turnConfidence < 0.65) {
      turnResult = {
        kind: 'need_clarification',
        question: 'I want to confirm what you need before planning.',
        questions: ['I want to confirm what you need before planning.'],
        recommendation: 'Share the deliverable type first',
        options: [
          { id: 'pdf', label: 'PDF' },
          { id: 'image', label: 'Image' },
          { id: 'video', label: 'Short video' },
        ],
        brief_field: 'deliverable',
        build_crew_cta: false,
        confidence: turnConfidence,
        brief,
      };
    }
  }

  // No keyword applyExplicitUserOverrides on production path.

  // Typed asset presence → I2I transform (not language keyword routing).
  const hasReadyImageAsset = ownedSessionAssets.some((a) =>
    /^image\/(png|jpeg|jpg|webp)$/i.test(a.mime_type),
  );
  brief = applyTypedSourceImageTransform(brief, hasReadyImageAsset);

  if (brief.confirmed) {
    brief = applyBriefDefaults(brief);
  }

  // Official Crew acceleration (hint only) — does not replace LLM plan / verifyCrewPlan.
  // Wrong modality → reject hint and continue grill/plan. Evidence is consumer-safe.
  let officialCrewAcceleration: ReturnType<typeof accelerateOfficialCrewFromIntent> | null =
    null;
  if (brief.confirmed || isBriefReadyToConfirm(brief, grillAssets)) {
    const intent = sessionBriefToIntentBrief(brief, {
      goal: briefToRequirementSummary(brief),
      ...(ownedSessionAssets.length
        ? {
            input_artifacts: inputArtifactsFromAssets(ownedSessionAssets),
          }
        : {}),
    });
    officialCrewAcceleration = accelerateOfficialCrewFromIntent(intent);
    // Touch production resolver alias so integration can assert same function identity.
    void resolveOfficialCrewForIntent;
  }

  // New drafts after confirm read ONLY brief. Follow-ups / edits use full chat
  // requirement so style changes land in step prompts.
  const requirementForDraft =
    session.crew_ref || !brief.confirmed
      ? buildRequirementSummary(
          [
            ...historyRows,
            {
              id: 'pending',
              session_id: sessionId,
              role: 'user',
              content,
              client_message_id: null,
              planner_result: null,
              seq: 0,
              created_at: nowIso(),
            },
          ],
          undefined,
        )
      : briefToRequirementSummary(brief);

  const { plannerResult, crew, brief: nextBrief } = await resolveAssistantPlannerOutcome(
    db,
    ownerUserId,
    turnResult,
    requirementForDraft,
    [...history, { role: 'user', content }],
    planner,
    options,
    content,
    session.crew_ref,
    brief,
    plannerUnavailable,
    sessionAssetIds,
    grillAssets,
    workerContext,
    localeOpts,
  );
  brief = nextBrief;

  // After Crew persist: create Quote preview (no Reserve / Task / wallet touch).
  let enrichedPlannerResult = plannerResult;
  let quoteForContext: { id: string; expires_at: string } | null = null;
  if (crew && plannerResult.kind === 'crew_plan') {
    try {
      const quote = await createQuote(
        db,
        ownerUserId,
        'crew',
        crew.id,
        {
          text: requirementForDraft,
          asset_ids: sessionAssetIds.length ? sessionAssetIds : undefined,
        },
        options.environment,
        {
          geo: options.geo ?? null,
          videoProcessEnv: options.videoProcessEnv ?? null,
        },
      );
      quoteForContext = { id: quote.id, expires_at: quote.expires_at };
      enrichedPlannerResult = {
        ...plannerResult,
        estimated_credits: quote.estimated_credits,
      };
    } catch {
      // Quote preview is best-effort; Start can refresh. Never fail the auto-build turn.
    }
  }

  const assistantText = formatPlannerReply(enrichedPlannerResult);
  const consumerPlannerResult = sanitizePlannerResultForConsumer(enrichedPlannerResult);
  const ts = nowIso();

  const userSeq = resumeUser ? resumeUser.seq : session.message_seq + 1;
  const assistantSeq = userSeq + 1;
  const userId = resumeUser?.id ?? `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const assistantId = `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const clientMessageId = input.client_message_id?.trim() || resumeUser?.client_message_id || null;
  const userCreatedAt = resumeUser?.created_at ?? ts;

  const nextTitle =
    session.title === 'New chat' || !session.title.trim()
      ? content.slice(0, 64)
      : session.title;

  const messageAssetJson = serializeAssetIdsJson(messageAssetIds);
  const sessionAssetJson = serializeAssetIdsJson(sessionAssetIds);

  if (!resumeUser) {
    await db
      .prepare(
        `INSERT INTO chat_messages (
           id, session_id, owner_user_id, role, content, client_message_id,
           planner_result_json, seq, created_at, asset_ids_json
         ) VALUES (?, ?, ?, 'user', ?, ?, NULL, ?, ?, ?)`,
      )
      .bind(
        userId,
        sessionId,
        ownerUserId,
        content,
        clientMessageId,
        userSeq,
        ts,
        messageAssetJson,
      )
      .run();
  }

  await db
    .prepare(
      `INSERT INTO chat_messages (
         id, session_id, owner_user_id, role, content, client_message_id,
         planner_result_json, seq, created_at, asset_ids_json
       ) VALUES (?, ?, ?, 'assistant', ?, NULL, ?, ?, ?, NULL)`,
    )
    .bind(
      assistantId,
      sessionId,
      ownerUserId,
      assistantText,
      JSON.stringify(consumerPlannerResult),
      assistantSeq,
      ts,
    )
    .run();

  const briefJson = serializeSessionBrief(brief);
  const rollingSummary =
    rebuildFrom != null && changeScope !== 'full'
      ? `change_scope=${changeScope};rebuild_from=${rebuildFrom};last_task=${priorRunContext.last_task_id ?? ''}`
      : session.rolling_summary ?? null;

  const nextRunContext =
    crew || quoteForContext
      ? await (async () => {
          const base = {
            ...priorRunContext,
            ...(crew ? { last_crew_id: crew.id } : {}),
            ...(quoteForContext
              ? {
                  last_quote_id: quoteForContext.id,
                  last_quote_expires_at: quoteForContext.expires_at,
                }
              : {}),
          };
          // Safe dual-write: Task Contract Lite + ConfirmationReceipt into existing JSON.
          // Authority requires server-derived ExplicitConfirmationAction this turn —
          // never planner/persisted brief.confirmed alone.
          if (brief.goals.document) {
            const locale =
              localeFromUserText(brief.content_topic ?? '') === 'zh-CN'
                ? 'zh-CN'
                : localeFromUserText(brief.content_topic ?? '') === 'zh-TW'
                  ? 'zh-TW'
                  : 'en';
            const projected = projectSessionBriefToContract(brief, locale);
            const boundHash = await hashTaskContract(projected);
            const turnId =
              clientMessageId ?? userId ?? `turn_${assistantSeq}`;
            const explicitAction = deriveExplicitConfirmationActionFromTurn({
              session_id: sessionId,
              turn_id: turnId,
              contract_hash: boundHash,
              pending_brief_field: pendingField,
              validated_choice_id: validatedConfirmChoiceId,
              user_content: content,
            });
            if (explicitAction) {
              try {
                const contract = await elevateContractWithExplicitUserConfirmation(
                  projected,
                  {
                    action: explicitAction,
                    session_id: sessionId,
                    turn_id: turnId,
                  },
                );
                const boundary = validateRequirementAuthorityBoundary(contract);
                if (boundary.ok) {
                  const receipt = await issueConfirmationReceipt({
                    contract,
                    scope: 'requirement',
                    explicitConfirmation: explicitAction,
                    session_id: sessionId,
                    turn_id: turnId,
                    action_bound_contract_hash: boundHash,
                  });
                  return {
                    ...base,
                    task_contract_lite: contract as unknown as Record<string, unknown>,
                    confirmation_receipt: receipt as unknown as Record<string, unknown>,
                  };
                }
              } catch {
                /* fall through to projected-only */
              }
            }
            // No valid this-turn action (or elevate/issue failed): keep inferred/hint only.
            return {
              ...base,
              task_contract_lite: projected as unknown as Record<string, unknown>,
            };
          }
          return base;
        })()
      : null;

  if (crew) {
    await db
      .prepare(
        `UPDATE chat_sessions
         SET title = ?, crew_ref = ?, last_message_at = ?, message_seq = ?, updated_at = ?,
             brief_json = ?, rolling_summary = ?, asset_ids_json = ?, run_context_json = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(
        nextTitle,
        crew.id,
        ts,
        assistantSeq,
        ts,
        briefJson,
        rollingSummary,
        sessionAssetJson,
        nextRunContext ? JSON.stringify(nextRunContext) : session.run_context_json ?? null,
        sessionId,
        ownerUserId,
      )
      .run();
  } else {
    await db
      .prepare(
        `UPDATE chat_sessions
         SET title = ?, last_message_at = ?, message_seq = ?, updated_at = ?,
             brief_json = ?, rolling_summary = ?, asset_ids_json = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(
        nextTitle,
        ts,
        assistantSeq,
        ts,
        briefJson,
        rollingSummary,
        sessionAssetJson,
        sessionId,
        ownerUserId,
      )
      .run();
  }

  const updated = await getSessionRow(db, ownerUserId, sessionId);
  if (!updated) throw new Error('CHAT_POST_FAILED');

  return {
    session: rowToSummary(updated, await countMessages(db, sessionId)),
    user_message: {
      id: userId,
      session_id: sessionId,
      role: 'user',
      content,
      client_message_id: clientMessageId,
      planner_result: null,
      seq: userSeq,
      created_at: userCreatedAt,
      ...(messageAssetIds.length ? { asset_ids: messageAssetIds } : {}),
    },
    assistant_message: {
      id: assistantId,
      session_id: sessionId,
      role: 'assistant',
      content: assistantText,
      client_message_id: null,
      planner_result: consumerPlannerResult,
      seq: assistantSeq,
      created_at: ts,
    },
    planner_result: consumerPlannerResult,
    ...(crew ? { crew } : {}),
    ...(officialCrewAcceleration
      ? {
          official_crew_selection: officialCrewAcceleration.hint
            ? officialCrewAcceleration.hint
            : officialCrewAcceleration.modality_rejected
              ? {
                  kind: 'official_crew_modality_rejected' as const,
                  reason: officialCrewAcceleration.modality_reason ?? 'modality rejected',
                }
              : { kind: 'official_crew_no_match' as const },
        }
      : {}),
  };
}

function buildRequirementSummary(
  messages: ChatMessage[],
  override?: string,
): string {
  const trimmed = override?.trim();
  if (trimmed) return trimmed.slice(0, 2000);

  const parts: string[] = [];
  for (const message of messages) {
    if (message.role === 'user' && message.content.trim()) {
      parts.push(message.content.trim());
    }
    if (
      message.role === 'assistant' &&
      message.planner_result?.kind === 'no_match' &&
      message.planner_result.summary.trim()
    ) {
      parts.push(`Context: ${message.planner_result.summary.trim()}`);
    }
  }

  const joined = parts.slice(-6).join('\n\n').trim();
  if (joined) return joined.slice(0, 2000);
  throw new ChatValidationError(
    'VALIDATION_ERROR',
    'Chat has no user requirement to draft a crew from.',
  );
}

function formatDraftFollowUp(crew: MyCrew): string {
  return formatPlannerReply(crewToPlannerResult(crew));
}

/**
 * B-draft: Planner drafts ordered steps (W-role+abilities → opaque worker_ref),
 * persists a private My Crew, appends Role-forward assistant note.
 * Platform-billed — never touches wallet / ledger.
 */
export async function buildCrewFromChat(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
  input: BuildCrewFromChatInput = {},
  planner: PlannerService = createPlannerStub(),
  options: PostChatMessageOptions = {},
): Promise<BuildCrewFromChatResult | null> {
  const session = await getSessionRow(db, ownerUserId, sessionId);
  if (!session) return null;

  const historyRows = await listMessagesSince(db, sessionId, 0);
  // Explicit build-crew CTA = server-derived confirmation (not planner/persisted brief.confirmed).
  const lastUserMessage = [...historyRows].reverse().find((m) => m.role === 'user');
  const ctaTurnId = lastUserMessage?.id
    ? `build_crew_cta:${lastUserMessage.id}`
    : `build_crew_cta:${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  let brief = parseSessionBrief(session.brief_json);
  if (brief.source_refused) {
    throw new CrewDraftError(
      'NEED_CLARIFICATION',
      'Required source asset was refused. Upload the file or change the goal — we will not silently downgrade.',
      { draft_kind: 'capability_gap' },
    );
  }
  if (!brief.confirmed) {
    if (!isBriefReadyToConfirm(brief) && input.summary?.trim()) {
      if (!brief.content_topic?.trim()) {
        brief = mergeBrief(brief, {
          content_topic: input.summary.trim().slice(0, 400),
        });
      }
    }
    if (historyRows.length) {
      for (const m of historyRows) {
        if (m.role === 'user') {
          if (!brief.content_topic?.trim() && m.content.trim().length >= 12) {
            brief = mergeBrief(brief, {
              content_topic: m.content.trim().slice(0, 400),
            });
          }
        }
      }
    }
    // Explicit CTA: if we have topic but no deliverable, accept custom.
    if (!brief.deliverable && brief.content_topic) {
      brief = { ...brief, deliverable: 'custom' };
    }
    // build-crew is an explicit accept-defaults action; message-flow Grill still
    // requires complete slots before summary confirm.
    const hasCore = Boolean(brief.deliverable?.trim() && brief.content_topic?.trim());
    if (!hasCore) {
      throw new CrewDraftError(
        'NEED_CLARIFICATION',
        'Confirm the brief (deliverable, topic, style, and scale) before drafting a crew.',
        { draft_kind: 'need_clarification', questions: missingBriefFields(brief) },
      );
    }
    brief = applyBriefDefaults({ ...brief, confirmed: true });
  }

  const requirementSummary = briefToRequirementSummary(brief) || buildRequirementSummary(historyRows, input.summary);

  /** Document path: elevate + ConfirmationReceipt from build_crew_cta action (dual-write later). */
  let documentAuthority:
    | {
        task_contract_lite: Record<string, unknown>;
        confirmation_receipt: Record<string, unknown>;
      }
    | {
        task_contract_lite: Record<string, unknown>;
      }
    | null = null;
  if (brief.goals.document) {
    const locale =
      localeFromUserText(brief.content_topic ?? '') === 'zh-CN'
        ? 'zh-CN'
        : localeFromUserText(brief.content_topic ?? '') === 'zh-TW'
          ? 'zh-TW'
          : 'en';
    const projected = projectSessionBriefToContract(brief, locale);
    const boundHash = await hashTaskContract(projected);
    const ctaAction = deriveExplicitConfirmationActionFromTurn({
      session_id: sessionId,
      turn_id: ctaTurnId,
      contract_hash: boundHash,
      build_crew_cta: true,
    });
    if (ctaAction) {
      try {
        const contract = await elevateContractWithExplicitUserConfirmation(projected, {
          action: ctaAction,
          session_id: sessionId,
          turn_id: ctaTurnId,
          expected_kind: 'build_crew_cta',
        });
        if (validateRequirementAuthorityBoundary(contract).ok) {
          const receipt = await issueConfirmationReceipt({
            contract,
            scope: 'requirement',
            explicitConfirmation: ctaAction,
            session_id: sessionId,
            turn_id: ctaTurnId,
            action_bound_contract_hash: boundHash,
            expected_kind: 'build_crew_cta',
          });
          documentAuthority = {
            task_contract_lite: contract as unknown as Record<string, unknown>,
            confirmation_receipt: receipt as unknown as Record<string, unknown>,
          };
        }
      } catch {
        documentAuthority = {
          task_contract_lite: projected as unknown as Record<string, unknown>,
        };
      }
    } else {
      documentAuthority = {
        task_contract_lite: projected as unknown as Record<string, unknown>,
      };
    }
  }

  const drafted = await draftAndPersistMyCrew(
    db,
    ownerUserId,
    requirementSummary,
    historyRows.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    })),
    planner,
    options,
    session.crew_ref,
    brief,
    parseAssetIdsJson(session.asset_ids_json),
  );

  if (!drafted.ok) {
    if (drafted.result.kind === 'need_clarification') {
      throw new CrewDraftError(
        'NEED_CLARIFICATION',
        drafted.result.question ??
          drafted.result.questions[0] ??
          'Need more detail before drafting a crew.',
        {
          draft_kind: 'need_clarification',
          questions: drafted.result.questions,
        },
      );
    }
    throw new CrewDraftError(
      'CREW_DRAFT_UNAVAILABLE',
      drafted.result.kind === 'no_match'
        ? drafted.result.summary
        : 'Cannot draft this crew.',
      { draft_kind: 'capability_gap' },
    );
  }

  const crew = drafted.crew;
  let plannerResult = crewToPlannerResult(crew);
  const assetIds = parseAssetIdsJson(session.asset_ids_json);
  let runContextJson = session.run_context_json ?? null;
  try {
    const quote = await createQuote(
      db,
      ownerUserId,
      'crew',
      crew.id,
      {
        text: requirementSummary,
        asset_ids: assetIds.length ? assetIds : undefined,
      },
      options.environment,
      {
        geo: options.geo ?? null,
        videoProcessEnv: options.videoProcessEnv ?? null,
      },
    );
    plannerResult = { ...plannerResult, estimated_credits: quote.estimated_credits };
    const prior = parseRunContext(session.run_context_json);
    runContextJson = JSON.stringify({
      ...prior,
      last_crew_id: crew.id,
      last_quote_id: quote.id,
      last_quote_expires_at: quote.expires_at,
      ...(documentAuthority ?? {}),
    });
  } catch {
    // Preview quote is best-effort — still dual-write authority when document CTA succeeded.
    if (documentAuthority) {
      const prior = parseRunContext(session.run_context_json);
      runContextJson = JSON.stringify({
        ...prior,
        last_crew_id: crew.id,
        ...documentAuthority,
      });
    }
  }
  const ts = nowIso();
  const assistantSeq = session.message_seq + 1;
  const assistantId = `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const assistantText = formatDraftFollowUp(crew);

  await db
    .prepare(
      `INSERT INTO chat_messages (
         id, session_id, owner_user_id, role, content, client_message_id,
         planner_result_json, seq, created_at
       ) VALUES (?, ?, ?, 'assistant', ?, NULL, ?, ?, ?)`,
    )
    .bind(
      assistantId,
      sessionId,
      ownerUserId,
      assistantText,
      JSON.stringify(plannerResult),
      assistantSeq,
      ts,
    )
    .run();

  await db
    .prepare(
      `UPDATE chat_sessions
       SET crew_ref = ?, last_message_at = ?, message_seq = ?, updated_at = ?, brief_json = ?,
           run_context_json = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
    .bind(
      crew.id,
      ts,
      assistantSeq,
      ts,
      serializeSessionBrief(brief),
      runContextJson,
      sessionId,
      ownerUserId,
    )
    .run();

  const updated = await getSessionRow(db, ownerUserId, sessionId);
  if (!updated) throw new Error('CHAT_BUILD_CREW_FAILED');

  return {
    crew_id: crew.id,
    crew,
    session: rowToSummary(updated, await countMessages(db, sessionId)),
    assistant_message: {
      id: assistantId,
      session_id: sessionId,
      role: 'assistant',
      content: assistantText,
      client_message_id: null,
      planner_result: plannerResult,
      seq: assistantSeq,
      created_at: ts,
    },
  };
}

/**
 * Flush optimistic local user messages (no planner). Idempotent by client_message_id.
 * Focus sync should follow with GET …?since_seq= to pull server truth.
 */
export async function flushChatMessages(
  db: D1Database,
  ownerUserId: string,
  sessionId: string,
  input: FlushChatMessagesInput,
): Promise<ChatSessionDetail | null> {
  const session = await getSessionRow(db, ownerUserId, sessionId);
  if (!session) return null;

  const messages = input.messages ?? [];
  let seq = session.message_seq;
  let lastAt = session.last_message_at;
  let title = session.title;

  for (const item of messages) {
    const content = item.content?.trim();
    const clientId = item.client_message_id?.trim();
    if (!content || !clientId) {
      throw new ChatValidationError(
        'VALIDATION_ERROR',
        'Each flush message requires content and client_message_id.',
      );
    }

    const existing = await findByClientMessageId(db, sessionId, clientId);
    if (existing) continue;

    seq += 1;
    const id = `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const createdAt = item.created_at?.trim() || nowIso();
    lastAt = createdAt;
    if (title === 'New chat' || !title.trim()) {
      title = content.slice(0, 64);
    }

    await db
      .prepare(
        `INSERT INTO chat_messages (
           id, session_id, owner_user_id, role, content, client_message_id,
           planner_result_json, seq, created_at
         ) VALUES (?, ?, ?, 'user', ?, ?, NULL, ?, ?)`,
      )
      .bind(id, sessionId, ownerUserId, content, clientId, seq, createdAt)
      .run();
  }

  if (seq !== session.message_seq) {
    const ts = nowIso();
    await db
      .prepare(
        `UPDATE chat_sessions
         SET title = ?, last_message_at = ?, message_seq = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(title, lastAt, seq, ts, sessionId, ownerUserId)
      .run();
  }

  return getChatSessionDetail(db, ownerUserId, sessionId);
}
