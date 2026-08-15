/**
 * Grill clarification builders + choice contract validation.
 * Language-agnostic brief fields; copy is locale-localized from IntentBrief state.
 * Options must be mutually exclusive on one decision dimension and applyable via applyChoiceToBrief.
 */

import { localeFromUserText } from './language';
import {
  applyChoiceToBrief,
  briefIsDocx,
  briefIsI2i,
  briefIsI2v,
  briefIsMarkdown,
  briefIsPdf,
  briefIsT2i,
  briefWantsIllustrations,
  isIllustrationFlagOnly,
  missingBriefFields,
  VISUAL_STYLE_IDS,
  type SessionBrief,
} from './session-brief';
import type {
  PlannerBriefField,
  PlannerClarificationOption,
  PlannerResult,
} from './types';

export type GrillChoiceValidation =
  | { ok: true }
  | { ok: false; code: 'INVALID_CHOICE' | 'STALE_CLARIFICATION'; message: string };

function isDocumentBrief(brief: SessionBrief): boolean {
  return (
    brief.goals.document ||
    briefIsPdf(brief) ||
    briefIsDocx(brief) ||
    briefIsMarkdown(brief)
  );
}

/** Option ids that applyChoiceToBrief accepts for a field given current brief. */
export function allowlistedChoiceIds(
  field: PlannerBriefField,
  brief: SessionBrief,
): Set<string> {
  if (field === 'confirm') {
    return new Set(['confirm', 'ready', 'yes', 'edit', 'no', 'revise']);
  }
  if (field === 'deliverable') {
    return new Set([
      'pdf',
      'illustrated-pdf',
      'docx',
      'word',
      'markdown',
      'md',
      'text',
      'image',
      't2i',
      'wallpaper',
      'video',
      'i2v',
      // Format-gap / capability pause — goals unchanged; unconfirm to avoid re-draft loop.
      'ack_capability_gap',
      'keep_goals',
    ]);
  }
  if (field === 'style_media') {
    // Two-phase style_media for documents:
    // Phase 1 (no image goal): illustration yes/no (text-only vs illustrated)
    // Phase 2 (image goal + illustration-flag-only): visual style (clean/cinematic/illustration)
    const isIllustratedDocNeedingVisualStyle =
      isDocumentBrief(brief) &&
      brief.goals.image &&
      isIllustrationFlagOnly(brief.style_media);

    if (isIllustratedDocNeedingVisualStyle) {
      // Phase 2: visual style options only
      const ids = new Set([
        ...VISUAL_STYLE_IDS,
        'ack_capability_gap',
        'keep_goals',
      ]);
      return ids;
    }

    // Phase 1: illustration yes/no
    const ids = new Set([
      'illustrated',
      'with-illustrations',
      'ack_capability_gap',
      'keep_goals',
      'confirm_downgrade_no_images',
    ]);
    // text-only is allowlisted only when it will apply (no sticky image goal)
    if (!brief.goals.image) {
      ids.add('text-only');
      ids.add('text_only');
      ids.add('no-illustrations');
    }
    // wallpaper is a deliverable-style choice — not on document media strategy
    if (!isDocumentBrief(brief)) {
      ids.add('wallpaper');
    }
    return ids;
  }
  if (field === 'scale') {
    return new Set(['short', 'medium', 'long', '5s', '480p']);
  }
  if (field === 'content_topic') {
    return new Set(['promo', 'report', 'other']);
  }
  if (field === 'research_kind') {
    return new Set(['quick', 'thorough', 'comprehensive']);
  }
  return new Set();
}

type Locale = 'zh-TW' | 'zh-CN' | 'en';

type FieldCopy = {
  q: string;
  rec: string;
  recommended_choice_id: string;
  options: PlannerClarificationOption[];
};

function documentStyleMediaCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '这份文件需要插图吗？',
      rec: '纯文字即可先出第一版 PDF。',
      recommended_choice_id: 'text-only',
      options: [
        { id: 'text-only', label: '文字为主，无需插图' },
        { id: 'illustrated', label: '需要插图（图可另下）' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '這份文件需要插圖嗎？',
      rec: '純文字即可先出第一版 PDF。',
      recommended_choice_id: 'text-only',
      options: [
        { id: 'text-only', label: '文字為主，無需插圖' },
        { id: 'illustrated', label: '需要插圖（圖可另下）' },
      ],
    };
  }
  return {
    q: 'Does this document need illustrations?',
    rec: 'Text-only is fine for a first PDF.',
    recommended_choice_id: 'text-only',
    options: [
      { id: 'text-only', label: 'Text-first, no illustrations' },
      { id: 'illustrated', label: 'Need illustrations (downloadable separately)' },
    ],
  };
}

function imageStyleCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '希望什么视觉风格？',
      rec: '可先用清晰写实风格。',
      recommended_choice_id: 'clean',
      options: [
        { id: 'clean', label: '清晰写实' },
        { id: 'cinematic', label: '电影感' },
        { id: 'illustration', label: '插画风' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '希望什麼視覺風格？',
      rec: '可先用清晰寫實風格。',
      recommended_choice_id: 'clean',
      options: [
        { id: 'clean', label: '清晰寫實' },
        { id: 'cinematic', label: '電影感' },
        { id: 'illustration', label: '插畫風' },
      ],
    };
  }
  return {
    q: 'What visual style do you want?',
    rec: 'A clean, realistic look is a solid default.',
    recommended_choice_id: 'clean',
    options: [
      { id: 'clean', label: 'Clean / realistic' },
      { id: 'cinematic', label: 'Cinematic' },
      { id: 'illustration', label: 'Illustration style' },
    ],
  };
}

function deliverableCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '你想要什么交付物？',
      rec: 'PDF 文档是常见选择。',
      recommended_choice_id: 'pdf',
      options: [
        { id: 'pdf', label: 'PDF 文档' },
        { id: 'image', label: '静帧图／壁纸' },
        { id: 'video', label: '短视频' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '你想要什麼交付物？',
      rec: 'PDF 文件是常見選擇。',
      recommended_choice_id: 'pdf',
      options: [
        { id: 'pdf', label: 'PDF 文件' },
        { id: 'image', label: '靜幀圖／壁紙' },
        { id: 'video', label: '短影片' },
      ],
    };
  }
  return {
    q: 'What deliverable do you want?',
    rec: 'A PDF document is a common starting point.',
    recommended_choice_id: 'pdf',
    options: [
      { id: 'pdf', label: 'PDF document' },
      { id: 'image', label: 'Still image / wallpaper' },
      { id: 'video', label: 'Short video' },
    ],
  };
}

function contentTopicCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '主题／内容是什么？',
      rec: '一句话说明对象与目的即可。',
      recommended_choice_id: 'promo',
      options: [
        { id: 'promo', label: '产品推广计划' },
        { id: 'report', label: '工作／研究报告' },
        { id: 'other', label: '其他主题（请简述）' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '主題／內容是什麼？',
      rec: '一句話說明對象與目的即可。',
      recommended_choice_id: 'promo',
      options: [
        { id: 'promo', label: '產品推廣計劃' },
        { id: 'report', label: '工作／研究報告' },
        { id: 'other', label: '其他主題（請簡述）' },
      ],
    };
  }
  return {
    q: 'What is the topic / content?',
    rec: 'One sentence on subject and purpose is enough.',
    recommended_choice_id: 'promo',
    options: [
      { id: 'promo', label: 'Product promo plan' },
      { id: 'report', label: 'Work / research report' },
      { id: 'other', label: 'Other topic (briefly)' },
    ],
  };
}

function researchKindCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '需要多深入的研究？',
      rec: '快速摘要适合概览；深入调查适合正式报告。',
      recommended_choice_id: 'thorough',
      options: [
        { id: 'quick', label: '快速摘要（侧重要点）' },
        { id: 'thorough', label: '深入调查（含数据与案例）' },
        { id: 'comprehensive', label: '完整分析（多角度详细比较）' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '需要多深入的研究？',
      rec: '快速摘要適合概覽；深入調查適合正式報告。',
      recommended_choice_id: 'thorough',
      options: [
        { id: 'quick', label: '快速摘要（側重要點）' },
        { id: 'thorough', label: '深入調查（含數據與案例）' },
        { id: 'comprehensive', label: '完整分析（多角度詳細比較）' },
      ],
    };
  }
  return {
    q: 'How thorough should the research be?',
    rec: 'A quick summary works for overviews; thorough is better for formal reports.',
    recommended_choice_id: 'thorough',
    options: [
      { id: 'quick', label: 'Quick summary (key points only)' },
      { id: 'thorough', label: 'Thorough research (with data and examples)' },
      { id: 'comprehensive', label: 'Comprehensive analysis (multi-angle comparison)' },
    ],
  };
}

function scaleCopy(locale: Locale, illustrated: boolean): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: illustrated ? '规模如何？（字数与插图数量）' : '规模如何？（字数／时长／张数）',
      rec: illustrated
        ? '图文 PDF 建议同时选定字数与插图数。'
        : 'PDF 约 1500–2500 字是稳妥默认。',
      recommended_choice_id: 'medium',
      options: illustrated
        ? [
            { id: 'short', label: '短（约 800 字／2–3 张图）' },
            { id: 'medium', label: '中（约 1500–2500 字／3–5 张图）' },
            { id: 'long', label: '较长（3000+ 字／6–10 张图）' },
          ]
        : [
            { id: 'short', label: '短（约 800 字）' },
            { id: 'medium', label: '中（约 1500–2500 字）' },
            { id: 'long', label: '较长（3000+ 字）' },
          ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: illustrated ? '規模如何？（字數與插圖數量）' : '規模如何？（字數／時長／張數）',
      rec: illustrated
        ? '圖文 PDF 建議同時選定字數與插圖數。'
        : 'PDF 約 1500–2500 字是穩妥預設。',
      recommended_choice_id: 'medium',
      options: illustrated
        ? [
            { id: 'short', label: '短（約 800 字／2–3 張圖）' },
            { id: 'medium', label: '中（約 1500–2500 字／3–5 張圖）' },
            { id: 'long', label: '較長（3000+ 字／6–10 張圖）' },
          ]
        : [
            { id: 'short', label: '短（約 800 字）' },
            { id: 'medium', label: '中（約 1500–2500 字）' },
            { id: 'long', label: '較長（3000+ 字）' },
          ],
    };
  }
  return {
    q: illustrated
      ? 'What scale? (word count and illustration count)'
      : 'What scale? (word count / duration / image count)',
    rec: illustrated
      ? 'For an illustrated PDF, pick both length and image count.'
      : '~1500–2500 words is a solid PDF default.',
    recommended_choice_id: 'medium',
    options: illustrated
      ? [
          { id: 'short', label: 'Short (~800 words / 2–3 images)' },
          { id: 'medium', label: 'Medium (~1500–2500 words / 3–5 images)' },
          { id: 'long', label: 'Longer (3000+ words / 6–10 images)' },
        ]
      : [
          { id: 'short', label: 'Short (~800 words)' },
          { id: 'medium', label: 'Medium (~1500–2500 words)' },
          { id: 'long', label: 'Longer (3000+ words)' },
        ],
  };
}

function copyForField(
  field: PlannerBriefField,
  brief: SessionBrief,
  locale: Locale,
): FieldCopy {
  if (field === 'deliverable') return deliverableCopy(locale);
  if (field === 'content_topic') return contentTopicCopy(locale);
  if (field === 'style_media') {
    // Two-phase for documents: illustration yes/no first, then visual style
    if (isDocumentBrief(brief)) {
      // Phase 2: if goals.image and style_media is illustration-flag-only, ask visual style
      if (brief.goals.image && isIllustrationFlagOnly(brief.style_media)) {
        return imageStyleCopy(locale);
      }
      // Phase 1: illustration yes/no
      return documentStyleMediaCopy(locale);
    }
    if (briefIsT2i(brief) || briefIsI2i(brief) || briefIsI2v(brief)) {
      return imageStyleCopy(locale);
    }
    return documentStyleMediaCopy(locale);
  }
  if (field === 'scale') return scaleCopy(locale, briefWantsIllustrations(brief));
  if (field === 'research_kind') return researchKindCopy(locale);
  // confirm is handled elsewhere
  return deliverableCopy(locale);
}

/**
 * Deterministic fallback Grill for the next missing brief field.
 * Uses typed brief goals/deliverables — not user-text keyword routing.
 */
export function buildMissingFieldGrill(brief: SessionBrief, userText: string): PlannerResult {
  const locale = localeFromUserText(userText || brief.content_topic || '');
  const missing = missingBriefFields(brief);
  const field = (missing[0] ?? 'deliverable') as PlannerBriefField;
  const copy = copyForField(field, brief, locale);
  const allow = allowlistedChoiceIds(field, brief);
  // Document style_media: only allowlisted media-strategy ids (no wallpaper).
  // Image style freeform ids use label fallback in applyChoiceToBrief.
  const finalOptions = (
    field === 'style_media' && !isDocumentBrief(brief)
      ? copy.options
      : copy.options.filter((o) => allow.has(o.id) || field === 'content_topic' || field === 'scale')
  )
    .filter((o, i, arr) => arr.findIndex((x) => x.id === o.id) === i)
    .slice(0, 4)
    .map((o) => ({
      ...o,
      recommended: o.id === copy.recommended_choice_id,
    }));

  let recommended = copy.recommended_choice_id;
  if (!finalOptions.some((o) => o.id === recommended)) {
    recommended = finalOptions[0]?.id ?? recommended;
  }

  return {
    kind: 'need_clarification',
    question: copy.q,
    recommendation: copy.rec,
    recommended_choice_id: recommended,
    options: finalOptions.map((o) => ({
      ...o,
      recommended: o.id === recommended,
    })),
    questions: [copy.q],
    brief_field: field,
    build_crew_cta: false,
    brief: { ...brief, confirmed: false },
  };
}

/**
 * Server-owned fields where GLM options MUST be replaced by server copy.
 * GLM may invent layout-flavor ids (professional/policy/magazine) or
 * scale options like 精简版（5-10页）that are not in the allowlist.
 * These must be dropped and server copy used instead.
 */
const SERVER_OWNED_GRILL_FIELDS = new Set<PlannerBriefField>([
  'style_media',
  'scale',
  'research_kind',
]);

/** Drop bad options; ensure recommendation points at a surviving option id. */
export function normalizeClarificationGrill(
  result: Extract<PlannerResult, { kind: 'need_clarification' }>,
): Extract<PlannerResult, { kind: 'need_clarification' }> | null {
  const field = result.brief_field;
  const briefPatch = result.brief;
  const briefForAllow: SessionBrief = {
    version: 2,
    deliverable: briefPatch?.deliverable ?? null,
    deliverables: briefPatch?.deliverables ?? [],
    goals: {
      research: false,
      text: false,
      image: false,
      video: false,
      document: false,
      transform: false,
      ...(briefPatch?.goals ?? {}),
    },
    content_topic: briefPatch?.content_topic ?? null,
    style_media: briefPatch?.style_media ?? null,
    scale: briefPatch?.scale ?? null,
    research_kind: briefPatch?.research_kind ?? null,
    constraints: briefPatch?.constraints ?? {},
    confirmed: Boolean(briefPatch?.confirmed),
  };

  const seen = new Set<string>();
  const allow = field ? allowlistedChoiceIds(field, briefForAllow) : null;

  // For server-owned fields, enforce strict allowlist.
  // GLM may return layout-flavor ids (professional/policy/magazine) or
  // invalid scale options (精简版/5-10页) that are not valid.
  // style_media is server-owned only for documents; scale/research_kind are always server-owned.
  const isServerOwned =
    field &&
    SERVER_OWNED_GRILL_FIELDS.has(field) &&
    (field !== 'style_media' || isDocumentBrief(briefForAllow));

  const options: PlannerClarificationOption[] = [];
  for (const opt of result.options ?? []) {
    const id = opt.id?.trim();
    const label = opt.label?.trim();
    if (!id || !label) continue;
    if (seen.has(id)) continue;
    // Document style_media: strip wallpaper (wrong decision dimension)
    if (field === 'style_media' && isDocumentBrief(briefForAllow) && id === 'wallpaper') {
      continue;
    }
    // If we have an allowlist and image goal blocks text-only, drop it from offer
    if (allow && field === 'style_media' && !allow.has(id) && id === 'text-only') {
      continue;
    }
    // Server-owned fields: strictly enforce allowlist (drop GLM-invented options)
    if (isServerOwned && allow && !allow.has(id)) {
      continue;
    }
    if (allow && field && field !== 'style_media' && field !== 'content_topic' && field !== 'scale') {
      if (!allow.has(id) && field === 'deliverable' && !allow.has(id)) {
        // keep unknown deliverable ids only if in allowlist
        if (!allow.has(id)) continue;
      }
    }
    if (field === 'deliverable' && allow && !allow.has(id)) continue;
    seen.add(id);
    options.push({ id, label: label.slice(0, 120) });
    if (options.length >= 4) break;
  }

  // Server-owned fields: if GLM options were all filtered out, return null
  // to fall back to server copy in buildMissingFieldGrill.
  if (options.length === 0) return null;

  let recommended =
    result.recommended_choice_id?.trim() ||
    (result.recommendation
      ? options.find((o) =>
          result.recommendation!.toLowerCase().includes(o.label.toLowerCase().slice(0, 12)),
        )?.id
      : undefined) ||
    options[0]!.id;
  if (!options.some((o) => o.id === recommended)) {
    recommended = options[0]!.id;
  }

  const question = (result.question ?? result.questions[0] ?? '').trim();
  if (!question) return null;

  return {
    ...result,
    question,
    questions: [question],
    options,
    recommended_choice_id: recommended,
    ...(result.recommendation ? { recommendation: result.recommendation } : {}),
  };
}

export function validateGrillChoice(input: {
  pendingField: PlannerBriefField | null;
  pendingOptions: PlannerClarificationOption[];
  choiceId: string;
  brief: SessionBrief;
}): GrillChoiceValidation {
  const choiceId = input.choiceId.trim();
  if (!choiceId) {
    return {
      ok: false,
      code: 'INVALID_CHOICE',
      message: 'choice_id is required for clarification answers.',
    };
  }
  if (!input.pendingField) {
    return {
      ok: false,
      code: 'STALE_CLARIFICATION',
      message: 'This question was updated. Please refresh and choose again.',
    };
  }

  const optionIds = new Set(
    input.pendingOptions.map((o) => o.id.trim().toLowerCase()).filter(Boolean),
  );
  if (optionIds.size > 0 && !optionIds.has(choiceId.toLowerCase())) {
    return {
      ok: false,
      code: 'INVALID_CHOICE',
      message: 'That choice is not valid for the current question. Please pick one of the options.',
    };
  }

  const applied = applyChoiceToBrief(
    input.brief,
    input.pendingField,
    choiceId,
    input.pendingOptions.find((o) => o.id.toLowerCase() === choiceId.toLowerCase())?.label,
  );
  if (!applied) {
    // Sticky image + text-only → actionable, not vague 400
    if (
      input.pendingField === 'style_media' &&
      input.brief.goals.image &&
      /^(text-only|text_only|no-illustrations)$/i.test(choiceId)
    ) {
      return {
        ok: false,
        code: 'INVALID_CHOICE',
        message:
          'Removing illustrations needs an explicit confirmation choice. Please pick a listed option.',
      };
    }
    return {
      ok: false,
      code: 'INVALID_CHOICE',
      message: 'That choice cannot be applied to the current question. Please pick another option.',
    };
  }

  return { ok: true };
}
