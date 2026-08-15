/**
 * Grill clarification builders + choice contract validation.
 * Language-agnostic brief fields; copy is locale-localized from IntentBrief state.
 * Options must be mutually exclusive on one decision dimension and applyable via applyChoiceToBrief.
 */

import {
  emptyAssetState,
  inferCapabilityFamily,
  type BriefAssetState,
} from './capability-family';
import { localeFromUserText, resolvePlannerContentLocale } from './language';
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
    // After illustrated is chosen, style_media asks visual look (not yes/no again).
    if (isDocumentBrief(brief) && brief.goals.image) {
      ids.add('clean');
      ids.add('cinematic');
      ids.add('illustration');
    }
    // wallpaper is a deliverable-style choice — not on document media strategy
    if (!isDocumentBrief(brief)) {
      ids.add('wallpaper');
    }
    return ids;
  }
  if (field === 'scale') {
    return new Set(['short', 'medium', 'long', '5s', '480p', '1', '1x', '4', '2k']);
  }
  if (field === 'content_topic') {
    return new Set(['promo', 'report', 'other']);
  }
  if (field === 'research_kind') {
    return new Set([
      'market',
      'academic',
      'competitive',
      'internal',
      'other',
      'quick',
      'thorough',
      'comprehensive',
    ]);
  }
  if (field === 'source_asset') {
    return new Set([
      'upload_source',
      'retry_upload',
      'have_source',
      'refuse_source',
      'no_source',
      'ack_capability_gap',
      'keep_goals',
    ]);
  }
  return new Set();
}

/** Fields that already have server-owned Grill copy — skip GLM and lock options. */
export const SERVER_OWNED_GRILL_FIELDS: ReadonlySet<PlannerBriefField> = new Set([
  'research_kind',
  'style_media',
  'scale',
  'deliverable',
  'content_topic',
  'source_asset',
]);

export function isServerOwnedGrillField(field: PlannerBriefField | null | undefined): boolean {
  return Boolean(field && SERVER_OWNED_GRILL_FIELDS.has(field));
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

function researchKindCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '这是哪一种研究？（依你提供的材料与推论，没有即时网页搜索）',
      rec: '先选市场／竞品，再决定篇幅。',
      recommended_choice_id: 'market',
      options: [
        { id: 'market', label: '市场研究' },
        { id: 'academic', label: '学术文献综述' },
        { id: 'competitive', label: '竞品分析' },
        { id: 'internal', label: '内部决策简报' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '這是哪一種研究？（依你提供的材料與推論，沒有即時網頁搜尋）',
      rec: '先選市場／競品，再決定篇幅。',
      recommended_choice_id: 'market',
      options: [
        { id: 'market', label: '市場研究' },
        { id: 'academic', label: '學術文獻綜述' },
        { id: 'competitive', label: '競品分析' },
        { id: 'internal', label: '內部決策簡報' },
      ],
    };
  }
  return {
    q: 'What kind of research? (Based on materials you provide and inference — no live web search.)',
    rec: 'Market or competitive is a common start.',
    recommended_choice_id: 'market',
    options: [
      { id: 'market', label: 'Market research' },
      { id: 'academic', label: 'Academic literature review' },
      { id: 'competitive', label: 'Competitive analysis' },
      { id: 'internal', label: 'Internal decision brief' },
    ],
  };
}

function sourceAssetCopy(locale: Locale, brief: SessionBrief): FieldCopy {
  const family = inferCapabilityFamily(brief);
  const refused = brief.source_refused;
  if (family === 'transform_av') {
    if (locale === 'zh-CN') {
      return {
        q: refused
          ? '没有片源就无法做影片处理，不能改成无声降级。要上传影片，还是维持原目标稍后再试？'
          : '请先上传要处理的影片。',
        rec: '需要现成影片才能继续。',
        recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
        options: refused
          ? [
              { id: 'upload_source', label: '我现在上传影片' },
              { id: 'keep_goals', label: '稍后再试（目标不变）' },
            ]
          : [
              { id: 'upload_source', label: '我现在上传影片' },
              { id: 'refuse_source', label: '不提供影片' },
            ],
      };
    }
    if (locale === 'zh-TW') {
      return {
        q: refused
          ? '沒有片源就無法做影片處理，不能改成無聲降級。要上傳影片，還是維持原目標稍後再試？'
          : '請先上傳要處理的影片。',
        rec: '需要現成影片才能繼續。',
        recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
        options: refused
          ? [
              { id: 'upload_source', label: '我現在上傳影片' },
              { id: 'keep_goals', label: '稍後再試（目標不變）' },
            ]
          : [
              { id: 'upload_source', label: '我現在上傳影片' },
              { id: 'refuse_source', label: '不提供影片' },
            ],
      };
    }
    return {
      q: refused
        ? 'Without a source video this transform cannot run — we will not silently downgrade. Upload a video, or keep the goal and try later?'
        : 'Please upload the video you want processed first.',
      rec: 'A ready video is required.',
      recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
      options: refused
        ? [
            { id: 'upload_source', label: 'I will upload a video now' },
            { id: 'keep_goals', label: 'Try later (keep the goal)' },
          ]
        : [
            { id: 'upload_source', label: 'I will upload a video now' },
            { id: 'refuse_source', label: 'I will not provide a video' },
          ],
    };
  }
  if (family === 'extract_ingest') {
    if (locale === 'zh-CN') {
      return {
        q: refused
          ? '没有文件就无法抽取，不能假装已读懂。要上传文件，还是维持原目标稍后再试？'
          : '请先上传要抽取的文件（PDF／DOCX／XLSX）。',
        rec: '需要可读的数字文件。',
        recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
        options: refused
          ? [
              { id: 'upload_source', label: '我现在上传文件' },
              { id: 'keep_goals', label: '稍后再试（目标不变）' },
            ]
          : [
              { id: 'upload_source', label: '我现在上传文件' },
              { id: 'refuse_source', label: '不提供文件' },
            ],
      };
    }
    if (locale === 'zh-TW') {
      return {
        q: refused
          ? '沒有文件就無法抽取，不能假裝已讀懂。要上傳文件，還是維持原目標稍後再試？'
          : '請先上傳要抽取的文件（PDF／DOCX／XLSX）。',
        rec: '需要可讀的數位文件。',
        recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
        options: refused
          ? [
              { id: 'upload_source', label: '我現在上傳文件' },
              { id: 'keep_goals', label: '稍後再試（目標不變）' },
            ]
          : [
              { id: 'upload_source', label: '我現在上傳文件' },
              { id: 'refuse_source', label: '不提供文件' },
            ],
      };
    }
    return {
      q: refused
        ? 'Without a source document we cannot extract — we will not pretend we read it. Upload a file, or keep the goal and try later?'
        : 'Please upload the document to extract (PDF / DOCX / XLSX) first.',
      rec: 'A ready born-digital file is required.',
      recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
      options: refused
        ? [
            { id: 'upload_source', label: 'I will upload a file now' },
            { id: 'keep_goals', label: 'Try later (keep the goal)' },
          ]
        : [
            { id: 'upload_source', label: 'I will upload a file now' },
            { id: 'refuse_source', label: 'I will not provide a file' },
          ],
    };
  }
  // transform_still / generate_motion image gate
  if (locale === 'zh-CN') {
    return {
      q: refused
        ? '没有原图就无法修图，不能改成空白生成。要上传原图，还是维持原目标稍后再试？'
        : '请先上传要处理的原图。',
      rec: '需要现成图片才能继续。',
      recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
      options: refused
        ? [
            { id: 'upload_source', label: '我现在上传原图' },
            { id: 'keep_goals', label: '稍后再试（目标不变）' },
          ]
        : [
            { id: 'upload_source', label: '我现在上传原图' },
            { id: 'refuse_source', label: '不提供原图' },
          ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: refused
        ? '沒有原圖就無法修圖，不能改成空白生成。要上傳原圖，還是維持原目標稍後再試？'
        : '請先上傳要處理的原圖。',
      rec: '需要現成圖片才能繼續。',
      recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
      options: refused
        ? [
            { id: 'upload_source', label: '我現在上傳原圖' },
            { id: 'keep_goals', label: '稍後再試（目標不變）' },
          ]
        : [
            { id: 'upload_source', label: '我現在上傳原圖' },
            { id: 'refuse_source', label: '不提供原圖' },
          ],
    };
  }
  return {
    q: refused
      ? 'Without a source image this edit cannot run — we will not silently switch to blank-canvas generation. Upload the original, or keep the goal and try later?'
      : 'Please upload the original image you want enhanced first.',
    rec: 'A ready image is required.',
    recommended_choice_id: refused ? 'keep_goals' : 'upload_source',
    options: refused
      ? [
          { id: 'upload_source', label: 'I will upload the original now' },
          { id: 'keep_goals', label: 'Try later (keep the goal)' },
        ]
      : [
          { id: 'upload_source', label: 'I will upload the original now' },
          { id: 'refuse_source', label: 'I will not provide an image' },
        ],
  };
}

function stillScaleCopy(locale: Locale): FieldCopy {
  if (locale === 'zh-CN') {
    return {
      q: '要几张、多大尺寸？',
      rec: '先出 1 张即可。',
      recommended_choice_id: '1',
      options: [
        { id: '1', label: '1 张图' },
        { id: '4', label: '4 张图' },
        { id: '2k', label: '约 2K／1 张' },
      ],
    };
  }
  if (locale === 'zh-TW') {
    return {
      q: '要幾張、多大尺寸？',
      rec: '先出 1 張即可。',
      recommended_choice_id: '1',
      options: [
        { id: '1', label: '1 張圖' },
        { id: '4', label: '4 張圖' },
        { id: '2k', label: '約 2K／1 張' },
      ],
    };
  }
  return {
    q: 'How many images, and what size?',
    rec: 'One image is a solid default.',
    recommended_choice_id: '1',
    options: [
      { id: '1', label: '1 image' },
      { id: '4', label: '4 images' },
      { id: '2k', label: 'About 2K / 1 image' },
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
  if (field === 'research_kind') return researchKindCopy(locale);
  if (field === 'source_asset') return sourceAssetCopy(locale, brief);
  if (field === 'style_media') {
    if (isDocumentBrief(brief)) {
      if (brief.goals.image && isIllustrationFlagOnly(brief.style_media)) {
        return imageStyleCopy(locale);
      }
      return documentStyleMediaCopy(locale);
    }
    if (briefIsT2i(brief) || briefIsI2i(brief) || briefIsI2v(brief)) {
      return imageStyleCopy(locale);
    }
    return documentStyleMediaCopy(locale);
  }
  if (field === 'scale') {
    const family = inferCapabilityFamily(brief);
    if (family === 'generate_still' || family === 'transform_still') {
      return stillScaleCopy(locale);
    }
    return scaleCopy(locale, briefWantsIllustrations(brief));
  }
  return deliverableCopy(locale);
}

/**
 * Deterministic fallback Grill for the next missing brief field.
 * Uses typed brief goals/deliverables — not user-text keyword routing.
 */
export function buildMissingFieldGrill(
  brief: SessionBrief,
  userText: string,
  assets: BriefAssetState = emptyAssetState(),
  opts?: { localeTexts?: string[]; localeFallback?: Locale },
): PlannerResult {
  const locale = resolvePlannerContentLocale(
    [userText, brief.content_topic, ...(opts?.localeTexts ?? [])],
    opts?.localeFallback,
  );
  const missing = missingBriefFields(brief, assets);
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

/** Drop bad options; ensure recommendation points at a surviving option id. */
export function normalizeClarificationGrill(
  result: Extract<PlannerResult, { kind: 'need_clarification' }>,
  sessionBrief?: SessionBrief,
  opts?: { localeTexts?: string[]; localeFallback?: Locale },
): Extract<PlannerResult, { kind: 'need_clarification' }> | null {
  const field = result.brief_field;
  const briefPatch = result.brief;
  const briefForAllow: SessionBrief = {
    version: 2,
    deliverable: briefPatch?.deliverable ?? sessionBrief?.deliverable ?? null,
    deliverables: briefPatch?.deliverables ?? sessionBrief?.deliverables ?? [],
    goals: {
      research: false,
      text: false,
      image: false,
      video: false,
      document: false,
      transform: false,
      ...(sessionBrief?.goals ?? {}),
      ...(briefPatch?.goals ?? {}),
    },
    content_topic: briefPatch?.content_topic ?? sessionBrief?.content_topic ?? null,
    style_media: briefPatch?.style_media ?? sessionBrief?.style_media ?? null,
    scale: briefPatch?.scale ?? sessionBrief?.scale ?? null,
    constraints: { ...(sessionBrief?.constraints ?? {}), ...(briefPatch?.constraints ?? {}) },
    confirmed: Boolean(briefPatch?.confirmed ?? sessionBrief?.confirmed),
    research_kind: briefPatch?.research_kind ?? sessionBrief?.research_kind ?? null,
    source_refused: Boolean(briefPatch?.source_refused ?? sessionBrief?.source_refused),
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
    // Document style_media: only illustration / visual-style ids (drop glm layout flavors).
    if (field === 'style_media' && isDocumentBrief(briefForAllow) && allow && !allow.has(id)) {
      continue;
    }
    if (field === 'style_media' && isDocumentBrief(briefForAllow) && id === 'wallpaper') {
      continue;
    }
    if (allow && field === 'style_media' && !allow.has(id) && id === 'text-only') {
      continue;
    }
    if (isServerOwned && allow && !allow.has(id)) continue;
    if (allow && field && field !== 'content_topic' && !allow.has(id)) continue;
    if (field === 'deliverable' && allow && !allow.has(id)) continue;
    seen.add(id);
    options.push({ id, label: label.slice(0, 120) });
    if (options.length >= 4) break;
  }

  if (isServerOwnedGrillField(field)) {
    const locale = resolvePlannerContentLocale(
      [
        briefForAllow.content_topic,
        result.question,
        result.questions[0],
        ...(opts?.localeTexts ?? []),
      ],
      opts?.localeFallback,
    );
    const topicLocale = resolvePlannerContentLocale([briefForAllow.content_topic || '']);
    const lockedLocale: Locale = topicLocale === 'zh-TW' ? 'zh-TW' : locale;
    const copy = copyForField(field, briefForAllow, lockedLocale);
    const allowCopy = allowlistedChoiceIds(field, briefForAllow);
    const lockedOpts = copy.options
      .filter((o) => allowCopy.has(o.id) || field === 'content_topic' || field === 'scale')
      .filter((o, i, arr) => arr.findIndex((x) => x.id === o.id) === i)
      .slice(0, 4)
      .map((o) => ({
        id: o.id,
        label: o.label.slice(0, 120),
        recommended: o.id === copy.recommended_choice_id,
      }));
    if (lockedOpts.length) {
      let recommended = copy.recommended_choice_id;
      if (!lockedOpts.some((o) => o.id === recommended)) recommended = lockedOpts[0]!.id;
      return {
        ...result,
        question: copy.q,
        questions: [copy.q],
        recommendation: copy.rec,
        recommended_choice_id: recommended,
        options: lockedOpts.map((o) => ({ ...o, recommended: o.id === recommended })),
        brief_field: field,
        build_crew_cta: false,
      };
    }
  }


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
