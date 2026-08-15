/**
 * Worker-specific step context / prompt builders.
 * Each role receives only the focused inputs needed for that step.
 */

import type { PlannerContentLocale } from './language';
import { localeFromUserText } from './language';
import type { SessionBrief } from './session-brief';
import { RESEARCH_OUTLINE_FLOOR_LINES, SHORT_REPORT_FLOOR_LINES } from './document-report-floor';

/** Soft cap for designer / T2I creative briefs (orchestration). */
export const DESIGNER_PROMPT_SOFT_MAX = 1500;
/** Hard cap for Runware positivePrompt. */
export const T2I_PROMPT_HARD_MAX = 3000;

export type WriterStepContext = {
  role: 'writer';
  prompt: string;
  expected_mime: 'text/markdown';
  topic: string;
  language_hint: string;
  style: string;
  scale: string;
};

export type ResearcherStepContext = {
  role: 'researcher';
  prompt: string;
  expected_mime: 'text/markdown' | 'application/json';
};

export type DesignerStepContext = {
  role: 'designer';
  prompt: string;
  expected_mime: 'image/png';
  image_count: number;
};

export type AssemblerStepContext = {
  role: 'assembler';
  prompt: string;
  reads: string[];
  config: {
    output_format: 'pdf' | 'docx';
    embed_images: boolean;
    page_size?: 'a4' | 'letter';
    template_id?: string;
  };
  expected_mime: 'application/pdf' | string;
};

export type AnimatorStepContext = {
  role: 'animator';
  prompt: string;
  expected_mime: 'video/mp4';
  config: { duration_sec: number; resolution: string };
};

function localeOf(brief: SessionBrief): PlannerContentLocale {
  // Topic language wins: a Traditional topic must not flip to zh-CN just because
  // a Grill option leaked 简体 style copy (插画风).
  const topic = (brief.content_topic ?? '').trim();
  if (topic && localeFromUserText(topic) === 'zh-TW') return 'zh-TW';
  return localeFromUserText(
    [brief.content_topic, brief.style_media, brief.scale, brief.deliverable]
      .filter(Boolean)
      .join(' '),
  );
}

function languageHint(brief: SessionBrief, locale: PlannerContentLocale): string {
  const topic = brief.content_topic ?? '';
  if (/中文|繁體|简体|簡體|zh-?tw|zh-?cn/i.test(topic) || locale.startsWith('zh')) {
    if (/简|簡|zh-?cn/i.test(topic)) return 'zh-CN';
    return 'zh-TW';
  }
  if (/english|\ben\b/i.test(topic) || locale === 'en') return 'en';
  return locale;
}

/** Concise user-facing brief line — never dumps Goals/Deliverables debug fields. */
export function briefTaskSummary(brief: SessionBrief): string {
  const parts = [
    brief.content_topic ? `主題：${brief.content_topic}` : null,
    brief.style_media ? `風格：${brief.style_media}` : null,
    brief.scale ? `篇幅：${brief.scale}` : null,
  ].filter(Boolean);
  return parts.join(' · ').slice(0, 400);
}

export function buildWriterStepContext(brief: SessionBrief): WriterStepContext {
  const locale = localeOf(brief);
  const topic = (brief.content_topic ?? '').trim() || '(topic)';
  const style = (brief.style_media ?? '').trim() || '';
  const scale = (brief.scale ?? '').trim() || '';
  const lang = languageHint(brief, locale);

  const floor =
    locale === 'zh-CN'
      ? SHORT_REPORT_FLOOR_LINES['zh-CN']
      : locale === 'zh-TW'
        ? SHORT_REPORT_FLOOR_LINES['zh-TW']
        : SHORT_REPORT_FLOOR_LINES.en;

  let prompt: string;
  if (locale === 'zh-CN') {
    prompt = [
      '撰写结构化 Markdown 正文（含目录/章节）。',
      `主题：${topic}`,
      `语言：${lang}`,
      style ? `风格：${style}` : null,
      scale ? `篇幅：${scale}` : null,
      ...floor,
      '输出：text/markdown。不要生成 PDF/DOCX，不要提及模型或供应商。',
    ]
      .filter(Boolean)
      .join('\n');
  } else if (locale === 'zh-TW') {
    prompt = [
      '撰寫結構化 Markdown 正文（含目錄／章節）。',
      `主題：${topic}`,
      `語言：${lang}`,
      style ? `風格：${style}` : null,
      scale ? `篇幅：${scale}` : null,
      ...floor,
      '輸出：text/markdown。不要產生 PDF/DOCX，不要提及模型或供應商。',
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    prompt = [
      'Write structured Markdown (include a TOC / clear sections).',
      `Topic: ${topic}`,
      `Language: ${lang}`,
      style ? `Style: ${style}` : null,
      scale ? `Length: ${scale}` : null,
      ...floor,
      'Output: text/markdown. Do not create PDF/DOCX. Do not mention models or providers.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return {
    role: 'writer',
    prompt: prompt.slice(0, 1600),
    expected_mime: 'text/markdown',
    topic,
    language_hint: lang,
    style,
    scale,
  };
}

export function buildResearcherStepContext(brief: SessionBrief): ResearcherStepContext {
  const locale = localeOf(brief);
  const topic = (brief.content_topic ?? '').trim() || '(research question)';
  const scale = (brief.scale ?? '').trim();
  const outline =
    locale === 'zh-CN'
      ? RESEARCH_OUTLINE_FLOOR_LINES['zh-CN'][0]
      : locale === 'zh-TW'
        ? RESEARCH_OUTLINE_FLOOR_LINES['zh-TW'][0]
        : RESEARCH_OUTLINE_FLOOR_LINES.en[0];
  const prompt =
    locale === 'zh-CN'
      ? `研究范围：${topic}${scale ? `\n证据与篇幅：${scale}` : ''}\n${outline}\n输出 Markdown 或 JSON 简报，供后续撰写使用。`
      : locale === 'zh-TW'
        ? `研究範圍：${topic}${scale ? `\n證據與篇幅：${scale}` : ''}\n${outline}\n輸出 Markdown 或 JSON 簡報，供後續撰寫使用。`
        : `Research scope: ${topic}${scale ? `\nEvidence / scale: ${scale}` : ''}\n${outline}\nOutput a Markdown or JSON brief for the writer.`;
  return {
    role: 'researcher',
    prompt: prompt.slice(0, 1600),
    expected_mime: 'text/markdown',
  };
}

/** Illustrated loop default N=2 (gate flips at 2). N=5 is a quality sample only. */
export const ILLUSTRATED_PDF_LOOP_N = 2;

export function parseIllustratedImageCount(scale: string | null | undefined): number {
  if (scale && /品質[樣样]本|quality[\s-]?sample/i.test(scale)) return 5;
  return ILLUSTRATED_PDF_LOOP_N;
}

/**
 * Parse image count from scale/constraints for designer step.
 * Illustrated docs stay at N=2; do not scrape page/word digits.
 */
function parseImageCount(scale: string | null | undefined, isIllustrated: boolean): number {
  if (scale && /品質[樣样]本|quality[\s-]?sample/i.test(scale)) {
    return 5;
  }
  if (isIllustrated) {
    return ILLUSTRATED_PDF_LOOP_N;
  }
  if (!scale) return 1;
  const m = scale.match(/(\d+)\s*(張|张|images?|illustrations?)/i);
  if (m) {
    const n = Number(m[1]);
    if (n >= 100) return 1;
    return Math.min(5, Math.max(1, n));
  }
  return 1;
}

export function buildDesignerStepContext(
  brief: SessionBrief,
  _opts?: { priorMarkdown?: string },
): DesignerStepContext {
  // priorMarkdown is intentionally ignored — never dump full document into T2I.
  void _opts;
  const locale = localeOf(brief);
  const subject = (brief.content_topic ?? '').trim() || 'illustration';
  const style = (brief.style_media ?? '').trim() || 'clean editorial illustration';

  // For illustrated documents (PDF/DOCX with goals.image), always use N=2.
  // Only quality-sample explicit override returns 5.
  const isIllustratedDoc =
    brief.goals.image &&
    (brief.goals.document ||
      /pdf|docx|document|報告|报告/i.test(brief.deliverable ?? ''));
  const count = parseImageCount(
    brief.constraints.image_count ?? brief.scale,
    isIllustratedDoc,
  );
  const aspect = /壁紙|壁纸|9\s*:\s*16|portrait/i.test(style) ? '9:16' : '4:3';

  let prompt: string;
  if (locale === 'zh-CN') {
    // Use 繁體 數量 even for zh-CN to avoid parseT2iImageCount mismatch
    // (the execute layer parses 數量, not 数量)
    prompt = [
      `主题：${subject}`,
      `视觉风格：${style.replace(/含插圖|含插图|需要插圖|需要插图/g, '').trim() || '清晰编辑插画'}`,
      `构图：信息图友好、留白清楚；數量 ${count}；比例约 ${aspect}`,
      '内容对应：根据上游文档的标题与章节，为关键观点制作相符插图，不要只画泛化主题图。',
      '安全：无文字水印、无暴力色情。输出静帧 PNG。',
    ].join('\n');
  } else if (locale === 'zh-TW') {
    prompt = [
      `主題：${subject}`,
      `視覺風格：${style.replace(/含插圖|含插图|需要插圖|需要插图/g, '').trim() || '清晰編輯插畫'}`,
      `構圖：資訊圖友好、留白清楚；數量 ${count}；比例約 ${aspect}`,
      '內容對應：依上游文件的標題與章節，為關鍵觀點製作相符插圖，不要只畫泛化主題圖。',
      '安全：無文字浮水印、無暴力色情。輸出靜幀 PNG。',
    ].join('\n');
  } else {
    prompt = [
      `Subject: ${subject}`,
      `Visual style: ${style.replace(/with illustrations?/i, '').trim() || 'clean editorial illustration'}`,
      `Composition: info-friendly, clear negative space; count ${count}; aspect ~${aspect}`,
      'Content alignment: use the upstream document headings to illustrate its key sections, not only a generic topic image.',
      'Safety: no text watermarks, no NSFW. Output still PNG.',
    ].join('\n');
  }

  return {
    role: 'designer',
    prompt: prompt.slice(0, DESIGNER_PROMPT_SOFT_MAX),
    expected_mime: 'image/png',
    image_count: count,
  };
}

export function buildAssemblerStepContext(input: {
  includeIllustrations: boolean;
  /** Align with skill.document.assemble runtime_ready formats. */
  outputFormat?: 'pdf' | 'docx' | 'xlsx' | 'pptx';
  markdownArtifactId: string;
  imageArtifactIds?: string[];
  locale?: PlannerContentLocale;
}): AssemblerStepContext {
  const format = input.outputFormat ?? 'pdf';
  const locale = input.locale ?? 'zh-TW';
  // Embed images only for formats that actually support it today (PDF/DOCX).
  const embedImages =
    input.includeIllustrations && (format === 'pdf' || format === 'docx');
  const reads = [
    input.markdownArtifactId,
    ...(embedImages ? input.imageArtifactIds ?? [] : []),
  ];

  const formatLabel =
    format === 'docx'
      ? 'DOCX'
      : format === 'xlsx'
        ? 'XLSX'
        : format === 'pptx'
          ? 'PPTX'
          : 'PDF';
  let prompt: string;
  if (embedImages) {
    prompt =
      locale === 'zh-CN'
        ? `将上游 Markdown 定稿与提供的 PNG/JPEG 插图确定性组装为格式化 ${formatLabel}（嵌入图片；不改写正文）。`
        : locale === 'en'
          ? `Deterministically assemble the upstream Markdown and supplied PNG/JPEG artifacts into a formatted ${formatLabel} (embed images; do not rewrite content).`
          : `將上游 Markdown 定稿與提供的 PNG/JPEG 插圖確定性組裝為格式化 ${formatLabel}（嵌入圖片；不改寫正文）。`;
  } else {
    prompt =
      locale === 'zh-CN'
        ? `将上游 Markdown 定稿确定性组装为格式化 ${formatLabel}（结构化输出；不改写内容）。`
        : locale === 'en'
          ? `Deterministically assemble the upstream Markdown into a formatted ${formatLabel} (structured layout; do not rewrite content).`
          : `將上游 Markdown 定稿確定性組裝為格式化 ${formatLabel}（結構化輸出；不改寫內容）。`;
  }

  const expected_mime =
    format === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : format === 'pptx'
          ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
          : 'application/pdf';

  return {
    role: 'assembler',
    prompt,
    reads,
    config: {
      output_format: format,
      embed_images: embedImages,
      page_size: 'a4',
      template_id: 'modern_simple',
    },
    expected_mime,
  };
}

export function buildAnimatorStepContext(brief: SessionBrief): AnimatorStepContext {
  const locale = localeOf(brief);
  const topic = (brief.content_topic ?? '').trim() || 'motion from still';
  const prompt =
    locale === 'zh-CN'
      ? `将提供的图片做成短视频（默认 ≤5 秒、约 480p）：${topic}`
      : locale === 'zh-TW'
        ? `將提供的圖片做成短影片（預設 ≤5 秒、約 480p）：${topic}`
        : `Turn the provided image into a short video (default ≤5s, ~480p): ${topic}`;
  return {
    role: 'animator',
    prompt: prompt.slice(0, 800),
    expected_mime: 'video/mp4',
    config: { duration_sec: 5, resolution: '480p' },
  };
}

/**
 * Build Runware positivePrompt for T2I.
 * NEVER concatenates prior Markdown body — only the designer brief (soft ≤1500, hard ≤3000).
 */
export function composeT2iPositivePrompt(
  designerPrompt: string,
  priorMarkdown?: string | null,
): string {
  const headings = (priorMarkdown ?? '')
    .split(/\r?\n/)
    .map((line) => line.match(/^\s{0,3}#{1,6}\s+(.{1,120})/)?.[1]?.trim())
    .filter((line): line is string => Boolean(line))
    .slice(0, 8);
  const outline = headings.length
    ? `\nDocument sections: ${headings.join(' | ').slice(0, 500)}`
    : '';
  return `${designerPrompt.trim()}${outline}`
    .slice(0, DESIGNER_PROMPT_SOFT_MAX)
    .slice(0, T2I_PROMPT_HARD_MAX);
}
