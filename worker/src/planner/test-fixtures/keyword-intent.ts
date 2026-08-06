/**
 * TEST-ONLY language-keyword intent helpers.
 * NEVER import from production chats/routes/openrouter/stub/scripted/modality-compiler.
 */
import type { CrewDraftPlan, CrewDraftResult, PlannerWorkerContext } from '../types';
import type { SessionBrief } from '../session-brief';
import {
  emptyBrief,
  explicitlyDeclinesIllustrations,
  explicitlyWantsIllustrations,
  mergeBrief,
  normalizeConfirmedBrief,
} from '../session-brief';
import { isCrewConfirmText } from '../confirm-text';
import {
  buildDeterministicI2iCrewPlan,
  buildDeterministicI2vCrewPlan,
  buildDeterministicPdfCrewPlan,
  buildDeterministicPdfCrewPlanResult,
  buildDeterministicT2iCrewPlan,
  mergeLockedSkeletonPrompts,
  type DeterministicDraftOptions,
} from '../deterministic-draft';

export { isCrewConfirmText };

export function wantsPdfDeliverable(text: string): boolean {
  const t = text.toLowerCase();
  return /pdf|推廣計劃|推广计划|推廣|推广|報告|报告|企劃|企划|document|markdown.?to.?pdf|下載成|下载成|做成pdf|做成 pdf/.test(t);
}

export function wantsI2vDeliverable(text: string): boolean {
  const t = text.toLowerCase();
  return /image.?to.?video|影片|视频|\bvideo\b|\bmp4\b|動畫|动画|鯊魚|鲨鱼|\bshark\b|短片|飄雪|飘雪|雪景|animator|做成.*片|photo.?to.?video|montage|voiceover|drone/.test(t);
}

export function wantsI2iStyleTransform(text: string): boolean {
  if (wantsPdfDeliverable(text)) return false;
  if (wantsI2vDeliverable(text)) return false;
  const t = text.toLowerCase();
  return /風格轉換|风格转换|換成.*風格|换成.*风格|改成.*風格|改成.*风格|修圖|修图|image.?to.?image|\bi2i\b|style.?transfer|style.?transform|轉成.*風|转成.*风|水彩風|水彩风|賽博龐克|赛博朋克|anime.?style|轉畫風|转画风/.test(t);
}

export function wantsT2iDeliverable(text: string): boolean {
  if (wantsPdfDeliverable(text)) return false;
  if (wantsI2vDeliverable(text)) return false;
  if (wantsI2iStyleTransform(text)) return false;
  if (/docx|\bword\b|報告|报告|研究|technical\s*analysis|五頁|5\s*頁|五页|markdown.?to|做成.*pdf|做成.*docx/i.test(text)) {
    return false;
  }
  const t = text.toLowerCase();
  return /壁紙|壁纸|wallpaper|海報|海报|封面圖|封面图|生成一張|生成一张|畫一張|画一张|做成.*壁紙|做成.*壁纸|圖片生成|图片生成|text.?to.?image|\bt2i\b|still.?image|繪製.*壁紙|绘制.*壁纸/.test(t);
}

function switchPrimaryDeliverable(brief: SessionBrief, deliverable: string): SessionBrief {
  const changed = brief.deliverable !== deliverable;
  return {
    ...brief,
    deliverable,
    deliverables: [deliverable],
    goals: changed
      ? { ...brief.goals, text: false, image: false, video: false, document: false }
      : { ...brief.goals },
    ...(changed ? { style_media: null, scale: null, constraints: {} } : {}),
  };
}

/** @deprecated TEST-ONLY — language keyword modality routing. */
export function applyExplicitUserOverrides(text: string, prev: SessionBrief): SessionBrief {
  const t = text.trim();
  if (!t) return { ...prev };
  let next = { ...prev, goals: { ...prev.goals }, deliverables: [...prev.deliverables] };
  if (/\bdocx\b|\bword\b|word\s*文件|word\s*文档|微軟?\s*word/i.test(t)) {
    next = switchPrimaryDeliverable(next, 'docx');
    next.goals.document = true;
    next.goals.text = true;
  } else if (/圖文\s*pdf|illustrated\s*pdf|插圖\s*pdf|插图\s*pdf/i.test(t)) {
    next = switchPrimaryDeliverable(next, 'pdf');
    next.style_media = next.style_media?.includes('插') ? next.style_media : '含插圖';
    next.goals.document = true;
    next.goals.image = true;
    next.goals.text = true;
  } else if (/\bpdf\b|PDF\s*文件|PDF\s*文档/i.test(t)) {
    next = switchPrimaryDeliverable(next, 'pdf');
    next.goals.document = true;
    next.goals.text = true;
  } else if (/markdown|\.md\b|純文字|纯文字/i.test(t) && !/\bpdf\b|\bdocx\b/i.test(t)) {
    next = switchPrimaryDeliverable(next, 'markdown');
    next.goals.text = true;
  }
  if (/研究|research|技術分析|技术分析/i.test(t)) {
    next.goals.research = true;
    next.goals.text = true;
  }
  if (explicitlyDeclinesIllustrations(t)) {
    next.goals.image = false;
    next.style_media = '文字為主，無需插圖';
  } else if (explicitlyWantsIllustrations(t)) {
    next.goals.image = true;
  }
  if (/壁紙|壁纸|wallpaper/i.test(t) && !/\bpdf\b|\bdocx\b|報告|报告|研究/i.test(t)) {
    next = switchPrimaryDeliverable(next, 'image');
    next.style_media = '壁紙／靜幀';
    next.goals.image = true;
  }
  if (/\bvideo\b|影片|视频|i2v|短片/i.test(t) && !/\bpdf\b|\bdocx\b|報告|报告/i.test(t)) {
    next = switchPrimaryDeliverable(next, 'video');
    next.style_media = '圖片轉動畫面';
    next.goals.video = true;
  }
  return mergeBrief(next, {});
}

/** @deprecated TEST-ONLY */
export function extractBriefFromUserText(text: string, prev: SessionBrief): SessionBrief {
  const t = text.trim();
  if (!t) return { ...prev };
  let next = applyExplicitUserOverrides(t, prev);
  if (!next.deliverable) {
    if (wantsPdfDeliverable(t)) {
      next.deliverable = 'pdf';
      next.goals.document = true;
      next.goals.text = true;
    } else if (wantsT2iDeliverable(t)) {
      next.deliverable = 'image';
      next.goals.image = true;
    } else if (wantsI2vDeliverable(t)) {
      next.deliverable = 'video';
      next.goals.video = true;
    }
  }
  if (/研究|research/i.test(t)) {
    next.goals.research = true;
    next.goals.text = true;
  }
  if (!next.content_topic && t.length >= 12 && !isCrewConfirmText(t)) {
    next.content_topic = t.slice(0, 400);
  }
  return mergeBrief(next, {});
}

/** @deprecated TEST-ONLY */
export function maybeDeterministicDraftOverride(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  llmResult: CrewDraftResult,
  options: DeterministicDraftOptions = {},
): CrewDraftResult {
  if (wantsPdfDeliverable(requirementSummary) || options.brief?.goals.document) {
    const pdf = buildDeterministicPdfCrewPlanResult(requirementSummary, allowlist, options);
    if (pdf.ok) return { kind: 'crew_plan', plan: pdf.plan };
    return { kind: 'capability_gap', message: pdf.message, ...(pdf.questions ? { questions: pdf.questions } : {}) };
  }
  if (wantsI2iStyleTransform(requirementSummary)) {
    const plan = buildDeterministicI2iCrewPlan(requirementSummary, allowlist, options);
    if (plan) return { kind: 'crew_plan', plan };
  }
  if (wantsT2iDeliverable(requirementSummary)) {
    const plan = buildDeterministicT2iCrewPlan(requirementSummary, allowlist, options);
    if (plan) return { kind: 'crew_plan', plan };
  }
  if (wantsI2vDeliverable(requirementSummary)) {
    const plan = buildDeterministicI2vCrewPlan(requirementSummary, allowlist, options);
    if (plan) return { kind: 'crew_plan', plan };
  }
  return llmResult;
}

void emptyBrief;
void normalizeConfirmedBrief;
void buildDeterministicPdfCrewPlan;
void mergeLockedSkeletonPrompts;
void (null as CrewDraftPlan | null);
